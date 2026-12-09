// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Roman Loginovskiy — Seedance Music Remover for DaVinci Resolve Studio

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const WorkflowIntegration = require('./WorkflowIntegration.node');

const PLUGIN_ID = 'com.antigravity.seedancestemremover';

function resolveEngineRoot() {
    const configPath = path.join(__dirname, 'config.json');
    try {
        if (fs.existsSync(configPath)) {
            const raw = fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '');
            const cfg = JSON.parse(raw);
            if (cfg && cfg.engineRoot && fs.existsSync(cfg.engineRoot)) {
                return cfg.engineRoot;
            }
        }
    } catch (_) {}
    return path.resolve(__dirname, '..');
}

const ENGINE_ROOT = resolveEngineRoot();
const VENV_PYTHON = process.platform === 'win32'
    ? path.join(ENGINE_ROOT, '.venv', 'Scripts', 'python.exe')
    : path.join(ENGINE_ROOT, '.venv', 'bin', 'python3');
const ENGINE_SCRIPT = path.join(ENGINE_ROOT, 'engine.py');
const LOG_FILE = path.join(ENGINE_ROOT, 'plugin.log');

const VIDEO_EXT_RE = /\.(mp4|mov|m4v|webm|mkv)$/i;

const STEM_META = {
    no_music: { label: 'No Music', color: 'Green' },
    dialog: { label: 'Dialogue', color: 'Orange' },
    effects: { label: 'Effects', color: 'Teal' },
    music: { label: 'Music', color: 'Yellow' }
};

let mainWindow = null;
let resolveObj = null;
let activeChild = null;
let tempPreviewRoots = [];
let lastLoggedSig = '';

// Live Resolve object references for the most recent scanSelection()
const targetCache = new Map();

function writeLog(level, msg) {
    try {
        const line = `[${new Date().toISOString()}] [${level}] ${msg}\n`;
        fs.appendFileSync(LOG_FILE, line, 'utf8');
    } catch (_) {}
}

function resetLogIfLarge() {
    try {
        if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 2 * 1024 * 1024) {
            fs.writeFileSync(LOG_FILE, '', 'utf8');
        }
    } catch (_) {}
}

async function getResolve() {
    if (!resolveObj) {
        const ok = await WorkflowIntegration.Initialize(PLUGIN_ID);
        if (!ok) {
            writeLog('ERROR', 'WorkflowIntegration.Initialize returned false');
            throw new Error('Failed to initialize DaVinci Resolve Workflow Integration.');
        }
        resolveObj = await WorkflowIntegration.GetResolve();
        if (!resolveObj) {
            writeLog('ERROR', 'WorkflowIntegration.GetResolve returned null');
            throw new Error('Failed to obtain DaVinci Resolve handle.');
        }
        writeLog('INFO', 'Connected to DaVinci Resolve Studio.');
    }
    return resolveObj;
}

async function getCurrentProject() {
    const resolve = await getResolve();
    const pm = await resolve.GetProjectManager();
    if (!pm) return null;
    return await pm.GetCurrentProject();
}

async function getClipProp(mpItem, key) {
    if (!mpItem) return '';
    try {
        const props = await mpItem.GetClipProperty();
        if (props && typeof props === 'object' && key in props) {
            return props[key] ?? '';
        }
    } catch (_) {}
    try {
        return (await mpItem.GetClipProperty(key)) ?? '';
    } catch (_) {}
    return '';
}

function normalizeTrackInfo(ti) {
    if (Array.isArray(ti) && ti.length >= 2) {
        return [String(ti[0]).toLowerCase(), Number(ti[1])];
    }
    if (ti && typeof ti === 'object') {
        const vals = Object.values(ti);
        if (vals.length >= 2) return [String(vals[0]).toLowerCase(), Number(vals[1])];
    }
    return ['', 0];
}

// ---------------------------------------------------------------------------
// Resolve: Scan Selection (Timeline or Media Pool)
// ---------------------------------------------------------------------------
async function handleScanSelection(_event, sourceMode) {
    targetCache.clear();
    let project;
    try {
        project = await getCurrentProject();
    } catch (err) {
        writeLog('ERROR', `scanSelection failed: ${err.message}`);
        return { ok: false, message: err.message, targets: [], sig: 'err' };
    }
    if (!project) {
        return { ok: false, message: 'No active DaVinci Resolve project.', targets: [], sig: 'no_proj' };
    }

    const targets = [];

    if (sourceMode === 'mediapool') {
        const mp = await project.GetMediaPool();
        const selected = (mp && (await mp.GetSelectedClips())) || [];
        let idx = 0;
        for (const clip of selected) {
            const filePath = String(await getClipProp(clip, 'File Path') || '');
            if (!filePath || !fs.existsSync(filePath)) continue;
            const id = `mp_${idx++}`;
            const name = String(await clip.GetName());
            const fps = parseFloat(await getClipProp(clip, 'FPS')) || 24;
            const frames = parseInt(await getClipProp(clip, 'Frames'), 10) || 0;
            targetCache.set(id, {
                id,
                kind: 'mediapool',
                name,
                filePath,
                mpItem: clip,
                videoItem: null,
                primaryItem: null,
                origAudioItems: []
            });
            targets.push({
                id,
                kind: 'mediapool',
                name,
                filePath,
                fileUrl: pathToFileURL(filePath).href,
                isVideo: VIDEO_EXT_RE.test(filePath),
                dirPath: path.dirname(filePath),
                trackLabel: 'Media Pool',
                startFrame: 0,
                durationFrames: frames,
                leftOffset: 0,
                fps,
                durationSec: frames > 0 ? frames / fps : 0,
                hasLinkedAudio: false,
                note: 'Media Pool'
            });
        }
        const sig = `mp:${targets.map((t) => `${t.filePath}|${t.durationFrames}`).join(';')}`;
        if (sig !== lastLoggedSig) {
            lastLoggedSig = sig;
            writeLog('INFO', `Selection changed (${sourceMode}): ${targets.map((t) => t.name).join(', ') || 'none'}`);
        }
        return {
            ok: targets.length > 0,
            message: targets.length > 0
                ? `Ready — ${targets.length} Media Pool clip${targets.length > 1 ? 's' : ''}`
                : 'Select one or more clips in the Media Pool.',
            targets,
            sig
        };
    }

    // Timeline mode
    const tl = await project.GetCurrentTimeline();
    if (!tl) {
        return { ok: false, message: 'No active Timeline in Resolve.', targets: [], sig: 'no_tl' };
    }

    const tlFps = parseFloat(await tl.GetSetting('timelineFrameRate')) || 24;
    let rawSelected = [];
    try {
        rawSelected = (await tl.GetSelectedClips()) || [];
    } catch (_) {
        rawSelected = [];
    }

    let fallbackPlayhead = false;
    if (!rawSelected || rawSelected.length === 0) {
        const cur = await tl.GetCurrentVideoItem();
        if (cur) {
            rawSelected = [cur];
            fallbackPlayhead = true;
        }
    }

    if (!rawSelected || rawSelected.length === 0) {
        return {
            ok: false,
            message: 'Click a clip on the Timeline (or place the playhead over one).',
            targets: [],
            sig: 'tl:empty'
        };
    }

    const seen = new Set();
    let idx = 0;

    for (const item of rawSelected) {
        let videoItem = null;
        const audioItems = [];
        let linked = [];
        try {
            linked = (await item.GetLinkedItems()) || [];
        } catch (_) {
            linked = [];
        }

        const group = [item, ...linked];
        const seenAudio = new Set();
        for (const g of group) {
            const [gType, gIdx] = normalizeTrackInfo(await g.GetTrackTypeAndIndex());
            if (gType === 'video' && !videoItem) {
                videoItem = g;
            } else if (gType === 'audio') {
                const aStart = Math.round(await g.GetStart());
                const aKey = `${gIdx}_${aStart}`;
                if (!seenAudio.has(aKey)) {
                    seenAudio.add(aKey);
                    audioItems.push(g);
                }
            }
        }

        const primary = videoItem || item;
        const [pType, pIdx] = normalizeTrackInfo(await primary.GetTrackTypeAndIndex());
        const startFrame = Math.round(await primary.GetStart());
        const durationFrames = Math.round(await primary.GetDuration());
        const leftOffset = Math.max(0, Math.round(await primary.GetLeftOffset()));

        const dedupKey = `${pType}_${pIdx}_${startFrame}_${durationFrames}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const mpItem = await primary.GetMediaPoolItem();
        const filePath = String(await getClipProp(mpItem, 'File Path') || '');
        if (!filePath || !fs.existsSync(filePath)) continue;

        const id = `tl_${idx++}`;
        const name = String(await primary.GetName());
        const trackLabel = `${pType === 'video' ? 'V' : 'A'}${pIdx}`;

        targetCache.set(id, {
            id,
            kind: 'timeline',
            name,
            filePath,
            mpItem,
            videoItem,
            primaryItem: primary,
            origAudioItems: audioItems
        });

        targets.push({
            id,
            kind: 'timeline',
            name,
            filePath,
            fileUrl: pathToFileURL(filePath).href,
            isVideo: VIDEO_EXT_RE.test(filePath),
            dirPath: path.dirname(filePath),
            trackLabel,
            startFrame,
            durationFrames,
            leftOffset,
            fps: tlFps,
            durationSec: durationFrames / tlFps,
            hasLinkedAudio: audioItems.length > 0,
            note: fallbackPlayhead ? `${trackLabel} (Playhead)` : trackLabel
        });
    }

    const sig = `tl:${targets.map((t) => `${t.filePath}|${t.trackLabel}|${t.startFrame}|${t.durationFrames}|${t.leftOffset}`).join(';')}`;
    if (sig !== lastLoggedSig) {
        lastLoggedSig = sig;
        writeLog('INFO', `Selection changed (timeline): ${targets.map((t) => `${t.name}@${t.note}`).join(', ') || 'none'}`);
    }

    return {
        ok: targets.length > 0,
        message: targets.length > 0
            ? `Synced — ${targets.length} timeline clip${targets.length > 1 ? 's' : ''}`
            : 'Selected clip(s) do not point to a readable file on disk.',
        targets,
        sig
    };
}

// ---------------------------------------------------------------------------
// Resolve: Media Pool & Frame-Exact Timeline Placement
// ---------------------------------------------------------------------------
async function getOrCreateStemsBin(mediaPool) {
    const root = await mediaPool.GetRootFolder();
    if (!root) return null;
    const subs = (await root.GetSubFolderList()) || [];
    for (const sub of subs) {
        if ((await sub.GetName()) === 'Seedance Stems') {
            return sub;
        }
    }
    return await mediaPool.AddSubFolder(root, 'Seedance Stems');
}

async function findExistingMpItem(folder, filePath) {
    const norm = path.resolve(filePath).toLowerCase();
    const clips = (await folder.GetClipList()) || [];
    for (const c of clips) {
        const p = String(await getClipProp(c, 'File Path') || '');
        if (p && path.resolve(p).toLowerCase() === norm) return c;
    }
    return null;
}

async function importWavToStemsBin(mediaPool, wavPath) {
    const origFolder = await mediaPool.GetCurrentFolder();
    const stemsBin = await getOrCreateStemsBin(mediaPool);
    if (stemsBin) await mediaPool.SetCurrentFolder(stemsBin);

    try {
        if (stemsBin) {
            const existing = await findExistingMpItem(stemsBin, wavPath);
            if (existing) {
                try {
                    await mediaPool.DeleteClips([existing]);
                } catch (_) {}
            }
        }
        const imported = await mediaPool.ImportMedia([wavPath]);
        if (imported && imported.length > 0) return imported[0];
        if (stemsBin) return await findExistingMpItem(stemsBin, wavPath);
        return null;
    } finally {
        if (origFolder) await mediaPool.SetCurrentFolder(origFolder);
    }
}

async function isAudioTrackFree(timeline, trackIndex, startFrame, endFrame) {
    const count = await timeline.GetTrackCount('audio');
    if (trackIndex > count) return true;
    const items = (await timeline.GetItemListInTrack('audio', trackIndex)) || [];
    for (const it of items) {
        const s = Math.round(await it.GetStart());
        const e = Math.round(await it.GetEnd());
        if (!(e <= startFrame || s >= endFrame)) {
            return false;
        }
    }
    return true;
}

async function ensureAudioTrack(timeline, trackIndex, trackName) {
    let count = await timeline.GetTrackCount('audio');
    while (count < trackIndex) {
        await timeline.AddTrack('audio', 'stereo');
        count = await timeline.GetTrackCount('audio');
        if (count === trackIndex && trackName) {
            try {
                await timeline.SetTrackName('audio', count, trackName);
            } catch (_) {}
        }
    }
}

async function handleApplyToTimeline(_event, payload) {
    const {
        targetId,
        stems,
        outputs = {},
        stagedStems = {},
        outdir,
        placeOnTimeline,
        replaceOriginal,
        replaceMode,
        muteMusic
    } = payload;

    const logs = [];
    const target = targetCache.get(targetId);
    if (!target) {
        writeLog('WARN', `applyToTimeline: target ${targetId} not in cache`);
        return { ok: false, message: 'Target clip reference expired. Select the clip again.', logs };
    }

    const project = await getCurrentProject();
    if (!project) return { ok: false, message: 'No active project.', logs };

    const mediaPool = await project.GetMediaPool();
    const tl = await project.GetCurrentTimeline();

    // 0. Materialize any requested stems from staged 32-bit float cache into final output folder
    const finalOutDir = outdir || path.dirname(target.filePath);
    const baseName = path.parse(target.filePath).name;
    const resolvedOutputs = { ...outputs };

    for (const stemKey of stems) {
        const existingPath = resolvedOutputs[stemKey];
        if (existingPath && fs.existsSync(existingPath)) continue;
        const stagedPath = stagedStems[stemKey];
        if (stagedPath && fs.existsSync(stagedPath)) {
            fs.mkdirSync(finalOutDir, { recursive: true });
            const destPath = path.join(finalOutDir, `${baseName}_${stemKey}.wav`);
            fs.copyFileSync(stagedPath, destPath);
            resolvedOutputs[stemKey] = destPath;
            logs.push(`Saved [${stemKey}]: ${destPath}`);
            writeLog('INFO', `Materialized staged stem [${stemKey}] -> ${destPath}`);
        }
    }

    // 1. Import WAVs to Media Pool ("Seedance Stems" bin)
    const importedMap = {};
    for (const stemKey of stems) {
        const wavPath = resolvedOutputs[stemKey];
        if (!wavPath || !fs.existsSync(wavPath)) continue;
        const mpClip = await importWavToStemsBin(mediaPool, wavPath);
        if (mpClip) {
            const meta = STEM_META[stemKey];
            if (meta && meta.color) {
                try { await mpClip.SetClipColor(meta.color); } catch (_) {}
            }
            importedMap[stemKey] = mpClip;
        } else {
            logs.push(`Warning: Failed to import ${path.basename(wavPath)} into Media Pool.`);
        }
    }

    if (!placeOnTimeline || target.kind !== 'timeline' || !tl) {
        const msg = `Imported ${Object.keys(importedMap).length} stem(s) into Media Pool ("Seedance Stems").`;
        logs.push(msg);
        writeLog('INFO', msg);
        return { ok: true, placedCount: Object.keys(importedMap).length, logs };
    }

    const primary = target.primaryItem || target.videoItem;
    const videoItem = target.videoItem;
    const origAudioItems = target.origAudioItems || [];

    const recStart = Math.round(await primary.GetStart());
    const duration = Math.round(await primary.GetDuration());
    const recEnd = recStart + duration;
    const leftOffset = Math.max(0, Math.round(await primary.GetLeftOffset()));

    let origAudioTrack = 1;
    if (origAudioItems.length > 0) {
        const indices = [];
        for (const ai of origAudioItems) {
            const [tType, tIdx] = normalizeTrackInfo(await ai.GetTrackTypeAndIndex());
            if (tType === 'audio') indices.push(tIdx);
        }
        if (indices.length > 0) origAudioTrack = Math.min(...indices);
    }

    // 2. Non-destructively replace or disable original audio
    if (replaceOriginal && origAudioItems.length > 0) {
        if (videoItem) {
            try {
                await tl.SetClipsLinked([videoItem, ...origAudioItems], false);
            } catch (_) {}
        }
        if (replaceMode === 'remove') {
            try {
                await tl.DeleteClips(origAudioItems, false);
                logs.push('Removed original audio from timeline (source file untouched).');
            } catch (err) {
                logs.push(`Warning: Could not remove original audio: ${err.message}`);
            }
        } else {
            for (const ai of origAudioItems) {
                try { await ai.SetClipEnabled(false); } catch (_) {}
            }
            logs.push('Muted original audio clip(s) on timeline.');
        }
    }

    // 3. Place demuxed WAV tracks with self-verifying 0-frame-exact duration
    let startSearchTrack = (replaceOriginal && replaceMode === 'remove')
        ? origAudioTrack
        : origAudioTrack + 1;
    if (startSearchTrack < 1) startSearchTrack = 1;

    const placedAudioItems = [];
    const usedTracks = new Set();

    for (const stemKey of stems) {
        const wavMp = importedMap[stemKey];
        if (!wavMp) continue;

        let trackIdx = startSearchTrack;
        while (usedTracks.has(trackIdx) || !(await isAudioTrackFree(tl, trackIdx, recStart, recEnd))) {
            trackIdx++;
        }
        usedTracks.add(trackIdx);

        const meta = STEM_META[stemKey] || { label: stemKey, color: 'Green' };
        await ensureAudioTrack(tl, trackIdx, meta.label);

        const wavFrames = parseInt(await getClipProp(wavMp, 'Frames'), 10) || 0;
        let srcStart = leftOffset;
        let srcEnd = leftOffset + duration;
        if (wavFrames > 0 && srcEnd > wavFrames) {
            srcEnd = wavFrames;
        }
        if (srcEnd <= srcStart) {
            srcStart = 0;
            srcEnd = wavFrames > 0 ? wavFrames : duration;
        }

        const clipInfo = {
            mediaPoolItem: wavMp,
            startFrame: srcStart,
            endFrame: srcEnd,
            mediaType: 2,
            trackIndex: trackIdx,
            recordFrame: recStart
        };

        let added = (await mediaPool.AppendToTimeline([clipInfo])) || [];
        if (added.length > 0) {
            let placedItem = added[0];
            try {
                const actualDur = Math.round(await placedItem.GetDuration());
                if (actualDur > 0 && actualDur !== duration) {
                    const diff = duration - actualDur;
                    await tl.DeleteClips([placedItem], false);
                    const adjusted = { ...clipInfo, endFrame: clipInfo.endFrame + diff };
                    const retry = (await mediaPool.AppendToTimeline([adjusted])) || [];
                    if (retry.length > 0) {
                        placedItem = retry[0];
                    }
                }
            } catch (_) {}

            try { await placedItem.SetClipColor(meta.color); } catch (_) {}
            if (stemKey === 'music' && muteMusic) {
                try { await placedItem.SetClipEnabled(false); } catch (_) {}
            }
            placedAudioItems.push(placedItem);
            const finalDur = Math.round(await placedItem.GetDuration());
            const line = `Placed ${meta.label} on A${trackIdx} (${finalDur}f vs video ${duration}f${stemKey === 'music' && muteMusic ? ', muted' : ''}).`;
            logs.push(line);
            writeLog('INFO', line);
        } else {
            const line = `Warning: AppendToTimeline failed for ${meta.label} on A${trackIdx}.`;
            logs.push(line);
            writeLog('WARN', line);
        }
    }

    // 4. Automatically link video clip to new audio track(s)
    if (videoItem && placedAudioItems.length > 0) {
        const toLink = (!replaceOriginal && origAudioItems.length > 0)
            ? [videoItem, ...origAudioItems, ...placedAudioItems]
            : [videoItem, ...placedAudioItems];
        try {
            const linkedOk = await tl.SetClipsLinked(toLink, true);
            if (linkedOk) {
                logs.push(`Linked video to ${placedAudioItems.length} new audio track(s).`);
            }
        } catch (err) {
            logs.push(`Warning: Could not link clips: ${err.message}`);
        }
    }

    return { ok: true, placedCount: placedAudioItems.length, logs };
}

// ---------------------------------------------------------------------------
// Engine Runner (CUDA Python subprocess + live JSON progress)
// ---------------------------------------------------------------------------
function handleSeparate(_event, opts) {
    return new Promise((resolvePromise) => {
        if (!fs.existsSync(VENV_PYTHON) || !fs.existsSync(ENGINE_SCRIPT)) {
            const msg = `Separation engine not found at ${ENGINE_SCRIPT}`;
            writeLog('ERROR', msg);
            resolvePromise({ ok: false, error: msg });
            return;
        }

        const previewDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seedance_preview_'));
        tempPreviewRoots.push(previewDir);

        writeLog('INFO', `Starting separation: ${opts.inputPath} (stems=${(opts.stems || []).join(',')}, quality=${opts.quality})`);

        const args = [
            ENGINE_SCRIPT,
            '--input', opts.inputPath,
            '--outdir', opts.outdir || path.dirname(opts.inputPath),
            '--stems', (opts.stems || ['no_music']).join(','),
            '--quality', opts.quality || 'ensemble',
            '--device', opts.device || 'auto',
            '--preview-dir', previewDir,
            ...(opts.stageOnly ? ['--stage-only'] : []),
            '--json-progress'
        ];

        const child = spawn(VENV_PYTHON, args, {
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe']
        });
        activeChild = child;

        let stdoutBuf = '';
        let stderrBuf = '';
        let donePayload = null;
        let errMessage = null;

        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => {
            stdoutBuf += chunk;
            const lines = stdoutBuf.split(/\r?\n/);
            stdoutBuf = lines.pop() || '';
            for (const raw of lines) {
                const line = raw.trim();
                if (!line) continue;
                try {
                    const evt = JSON.parse(line);
                    if (evt.type === 'done') donePayload = evt;
                    if (evt.type === 'error') errMessage = evt.message;
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('engine:event', evt);
                    }
                } catch (_) {}
            }
        });

        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => { stderrBuf += chunk; });

        child.on('close', (code) => {
            activeChild = null;
            if (code === 0 && donePayload) {
                writeLog('INFO', `Separation finished: ${donePayload.message}`);
                resolvePromise({ ok: true, result: donePayload });
            } else {
                const err = errMessage || stderrBuf.trim() || `Engine exited with code ${code}`;
                writeLog('ERROR', `Separation failed: ${err}`);
                resolvePromise({ ok: false, error: err });
            }
        });

        child.on('error', (err) => {
            activeChild = null;
            writeLog('ERROR', `Engine spawn error: ${err.message}`);
            resolvePromise({ ok: false, error: err.message });
        });
    });
}

function handleCancelSeparation() {
    if (activeChild) {
        try { activeChild.kill(); } catch (_) {}
        activeChild = null;
        writeLog('INFO', 'Separation cancelled by user.');
        return true;
    }
    return false;
}

async function handleReadAudioFile(_event, filePath) {
    try {
        if (!filePath || !fs.existsSync(filePath)) return null;
        return fs.readFileSync(filePath);
    } catch (_) {
        return null;
    }
}

async function handlePickFolder() {
    const res = await dialog.showOpenDialog(mainWindow, {
        properties: ['openDirectory', 'createDirectory']
    });
    if (res.canceled || !res.filePaths || res.filePaths.length === 0) return null;
    return res.filePaths[0];
}

function cleanupTempPreviews() {
    for (const dir of tempPreviewRoots) {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    }
    tempPreviewRoots = [];
}

// ---------------------------------------------------------------------------
// Electron Window Lifecycle
// ---------------------------------------------------------------------------
function registerHandlers() {
    ipcMain.handle('resolve:scanSelection', handleScanSelection);
    ipcMain.handle('resolve:applyToTimeline', handleApplyToTimeline);
    ipcMain.handle('resolve:pickFolder', handlePickFolder);
    ipcMain.handle('engine:separate', handleSeparate);
    ipcMain.handle('engine:cancel', handleCancelSeparation);
    ipcMain.handle('audio:readFile', handleReadAudioFile);
}

function createWindow() {
    resetLogIfLarge();
    writeLog('INFO', 'Launching Seedance Stem Remover v2.1 window...');

    mainWindow = new BrowserWindow({
        width: 800,
        height: 880,
        minWidth: 700,
        minHeight: 720,
        backgroundColor: '#141416',
        useContentSize: true,
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            sandbox: true
        }
    });

    mainWindow.setMenu(null);

    mainWindow.on('close', () => {
        writeLog('INFO', 'Closing plugin window.');
        handleCancelSeparation();
        cleanupTempPreviews();
        try { WorkflowIntegration.CleanUp(); } catch (_) {}
        app.quit();
    });

    mainWindow.loadFile('index.html');
}

app.whenReady().then(() => {
    registerHandlers();
    createWindow();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
