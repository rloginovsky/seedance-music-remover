// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Roman Loginovskiy — Seedance Music Remover

(() => {
    const STEM_COLORS = {
        dialog: '#ff9f0a',
        effects: '#5ac8fa',
        music: '#ffd60a'
    };

    const PRESETS = {
        no_music_1: ['no_music'],
        dx_fx_2: ['dialog', 'effects'],
        all_3: ['dialog', 'effects', 'music']
    };

    const POLL_INTERVAL_MS = 650;

    const state = {
        sourceMode: 'timeline',
        targets: [],
        activeTargetIdx: 0,
        lastSig: '',
        pollBusy: false,
        preset: 'no_music_1',
        selectedStems: new Set(['no_music']),
        placeOnTimeline: true,
        replaceOriginal: true,
        replaceMode: 'remove',
        muteMusic: true,
        nextToClip: true,
        customFolder: '',
        quality: 'ensemble',
        device: 'auto',
        running: false,
        // Map normalized filePath -> separation result ({ outputs, previews, waveforms, duration })
        results: new Map()
    };

    // Web Audio + Synced Video Preview Engine
    const audio = {
        ctx: null,
        buffers: {},
        sources: {},
        gains: {},
        playing: false,
        startedAt: 0,
        offset: 0,
        duration: 0,
        abMode: 'no_music', // original | no_music | custom
        muted: { dialog: false, effects: false, music: true },
        solo: null,
        rafId: null,
        loadedFileKey: null,
        loadedVideoUrl: null
    };

    // DOM refs
    const $ = (id) => document.getElementById(id);
    const clipName = $('clipName');
    const clipTrackBadge = $('clipTrackBadge');
    const clipCountBadge = $('clipCountBadge');
    const clipSubInfo = $('clipSubInfo');
    const clipDuration = $('clipDuration');
    const batchStrip = $('batchStrip');

    const videoStage = $('videoStage');
    const videoPreview = $('videoPreview');
    const videoModeBadge = $('videoModeBadge');

    const studioEmpty = $('studioEmpty');
    const studioActive = $('studioActive');
    const playBtn = $('playBtn');
    const playIcon = $('playIcon');
    const pauseIcon = $('pauseIcon');
    const timeReadout = $('timeReadout');

    const chkPlaceTimeline = $('chkPlaceTimeline');
    const chkReplaceAudio = $('chkReplaceAudio');
    const chkMuteMusic = $('chkMuteMusic');
    const chkNextToClip = $('chkNextToClip');
    const replaceAudioRow = $('replaceAudioRow');
    const muteMusicRow = $('muteMusicRow');
    const customFolderRow = $('customFolderRow');
    const customFolderInput = $('customFolderInput');

    const logDrawer = $('logDrawer');
    const logContent = $('logContent');
    const progressFill = $('progressFill');
    const statusText = $('statusText');
    const previewOnlyBtn = $('previewOnlyBtn');
    const primaryActionBtn = $('primaryActionBtn');
    const cancelBtn = $('cancelBtn');

    function fileKey(target) {
        return target && target.filePath ? target.filePath.toLowerCase() : '';
    }

    function getActiveTarget() {
        return state.targets[state.activeTargetIdx] || null;
    }

    function getResultFor(target) {
        const key = fileKey(target);
        return key ? state.results.get(key) || null : null;
    }

    function appendLog(line) {
        logContent.textContent += (logContent.textContent ? '\n' : '') + line;
        logContent.scrollTop = logContent.scrollHeight;
    }

    function setStatus(msg, pct = null) {
        statusText.textContent = msg;
        if (pct !== null) {
            progressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
        }
    }

    function fmtTime(sec) {
        if (!sec || !Number.isFinite(sec)) return '0:00.0';
        const m = Math.floor(sec / 60);
        const s = sec - m * 60;
        return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
    }

    function fmtTC(frames, fps) {
        if (!frames || !fps) return '--:--';
        const rfps = Math.round(fps);
        const totalSec = Math.floor(frames / rfps);
        const f = frames % rfps;
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
    }

    // -----------------------------------------------------------------------
    // Segmented Controls Helper
    // -----------------------------------------------------------------------
    function wireSegmented(containerId, onChange) {
        const el = $(containerId);
        el.addEventListener('click', (e) => {
            const btn = e.target.closest('.seg-btn');
            if (!btn) return;
            el.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            onChange(btn.dataset.value || btn.dataset.preset || btn.dataset.mode);
        });
    }

    function setSegmentedActive(containerId, attr, val) {
        const el = $(containerId);
        el.querySelectorAll('.seg-btn').forEach((b) => {
            b.classList.toggle('active', b.dataset[attr] === val);
        });
    }

    // -----------------------------------------------------------------------
    // Selection Auto-Sync & UI Refresh
    // -----------------------------------------------------------------------
    async function refreshSelection(silent = false) {
        if (state.running || state.pollBusy) return;
        state.pollBusy = true;
        try {
            if (!silent) setStatus('Syncing with DaVinci Resolve...');
            const res = await window.stemAPI.scanSelection(state.sourceMode);
            const sig = res.sig || '';

            // Always update target list so live Resolve IDs stay fresh,
            // but only reset preview/UI when the actual selection changed (or manual refresh)
            const changed = sig !== state.lastSig;
            state.targets = res.targets || [];
            if (state.activeTargetIdx >= state.targets.length) {
                state.activeTargetIdx = 0;
            }

            if (changed || !silent) {
                state.lastSig = sig;
                renderSelectedClip();
                await loadPreviewForActiveTarget();
                if (!silent || changed) {
                    setStatus(res.message || 'Ready.', 0);
                }
                updateButtons();
            }
        } catch (_) {
            // Ignore transient poll errors while Resolve is busy
        } finally {
            state.pollBusy = false;
        }
    }

    function renderSelectedClip() {
        const t = getActiveTarget();
        if (!t) {
            clipName.textContent = 'Click a clip in DaVinci Resolve';
            clipTrackBadge.hidden = true;
            clipCountBadge.hidden = true;
            clipSubInfo.textContent = 'Selection syncs automatically when you click a clip on the Timeline or Media Pool.';
            clipDuration.textContent = '--:--';
            batchStrip.hidden = true;
            return;
        }

        clipName.textContent = t.name;
        clipTrackBadge.textContent = t.note || t.trackLabel;
        clipTrackBadge.hidden = false;

        if (state.targets.length > 1) {
            clipCountBadge.textContent = `${state.targets.length} clips`;
            clipCountBadge.hidden = false;
            batchStrip.hidden = false;
            batchStrip.innerHTML = '';
            state.targets.forEach((item, idx) => {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = `batch-chip${idx === state.activeTargetIdx ? ' active' : ''}`;
                const doneMark = getResultFor(item) ? ' ✓' : '';
                chip.textContent = `${item.name}${doneMark}`;
                chip.addEventListener('click', () => {
                    state.activeTargetIdx = idx;
                    renderSelectedClip();
                    loadPreviewForActiveTarget();
                });
                batchStrip.appendChild(chip);
            });
        } else {
            clipCountBadge.hidden = true;
            batchStrip.hidden = true;
        }

        clipSubInfo.textContent = `${t.dirPath}  •  ${t.fps ? Math.round(t.fps) + ' fps' : ''}`;
        clipDuration.textContent = t.durationFrames ? fmtTC(t.durationFrames, t.fps) : fmtTime(t.durationSec);
    }

    function syncStemPills() {
        document.querySelectorAll('.stem-pill').forEach((pill) => {
            pill.classList.toggle('active', state.selectedStems.has(pill.dataset.stem));
        });
        muteMusicRow.hidden = !(state.placeOnTimeline && state.selectedStems.has('music'));
    }

    function syncControlVisibility() {
        replaceAudioRow.classList.toggle('row-disabled', !state.placeOnTimeline);
        $('replaceModeSegmented').classList.toggle('row-disabled', !state.replaceOriginal);
        muteMusicRow.hidden = !(state.placeOnTimeline && state.selectedStems.has('music'));
        customFolderRow.hidden = state.nextToClip;
        updateButtons();
    }

    function updateButtons() {
        const hasTargets = state.targets.length > 0;
        const hasStems = state.selectedStems.size > 0;
        const allReady = hasTargets && state.targets.every((t) => {
            const r = getResultFor(t);
            return Boolean(r && r.stagedStems);
        });

        previewOnlyBtn.disabled = state.running || !hasTargets || !hasStems;
        primaryActionBtn.disabled = state.running || !hasTargets || !hasStems;
        cancelBtn.hidden = !state.running;
        previewOnlyBtn.hidden = state.running;

        if (allReady) {
            primaryActionBtn.textContent = state.placeOnTimeline ? 'Apply to Timeline' : 'Import to Media Pool';
        } else {
            primaryActionBtn.textContent = state.placeOnTimeline ? 'Separate & Apply' : 'Separate & Import';
        }
    }

    // -----------------------------------------------------------------------
    // Video Preview Helpers
    // -----------------------------------------------------------------------
    function updateVideoBadge() {
        const res = getResultFor(getActiveTarget());
        if (!res) {
            videoModeBadge.textContent = 'Original Clip';
            return;
        }
        if (audio.abMode === 'original') {
            videoModeBadge.textContent = 'Audition: Original';
        } else if (audio.abMode === 'no_music') {
            videoModeBadge.textContent = 'Audition: No Music';
        } else {
            videoModeBadge.textContent = 'Audition: Custom Mix';
        }
    }

    function syncVideoElementForTarget(target, hasStems) {
        if (!target || !target.isVideo || !target.fileUrl) {
            videoPreview.pause();
            videoPreview.removeAttribute('src');
            videoPreview.load();
            audio.loadedVideoUrl = null;
            videoStage.hidden = true;
            videoStage.classList.remove('is-playing');
            return;
        }

        videoStage.hidden = false;
        videoPreview.muted = hasStems; // Unmuted for direct preview before separation; muted when Web Audio stems play
        updateVideoBadge();

        if (audio.loadedVideoUrl !== target.fileUrl) {
            audio.loadedVideoUrl = target.fileUrl;
            videoPreview.pause();
            videoStage.classList.remove('is-playing');
            videoPreview.src = target.fileUrl;
            videoPreview.load();

            // Seek to clip's timeline trim start so the poster frame matches Resolve
            const initialSec = target.leftOffset && target.fps ? target.leftOffset / target.fps : 0;
            const onMeta = () => {
                videoPreview.removeEventListener('loadedmetadata', onMeta);
                if (initialSec > 0 && Number.isFinite(videoPreview.duration) && initialSec < videoPreview.duration) {
                    try { videoPreview.currentTime = initialSec; } catch (_) {}
                }
            };
            videoPreview.addEventListener('loadedmetadata', onMeta);
        }
    }

    // -----------------------------------------------------------------------
    // Waveform Canvas Rendering & Synced Web Audio Playback
    // -----------------------------------------------------------------------
    function drawWaveform(stemKey, peaks, progressFrac) {
        const canvas = $(`wave-${stemKey}`);
        if (!canvas) return;
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(120, Math.floor(rect.width || 440));
        const h = Math.max(30, Math.floor(rect.height || 38));
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
        }

        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const bars = peaks && peaks.length ? peaks : new Array(140).fill(0.05);
        const count = bars.length;
        const gap = 1.5;
        const barW = Math.max(1.5, (w - gap * (count - 1)) / count);
        const color = STEM_COLORS[stemKey] || '#0a84ff';
        const mid = h / 2;

        for (let i = 0; i < count; i++) {
            const x = i * (barW + gap);
            const frac = i / count;
            const amp = Math.max(0.06, bars[i]);
            const barH = amp * (h - 6);
            ctx.fillStyle = frac <= progressFrac ? color : 'rgba(255, 255, 255, 0.22)';
            ctx.beginPath();
            ctx.roundRect(x, mid - barH / 2, barW, barH, 1.5);
            ctx.fill();
        }

        if (progressFrac > 0 && progressFrac < 1) {
            const px = progressFrac * w;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(px - 0.75, 2, 1.5, h - 4);
        }
    }

    function redrawAllWaveforms() {
        const res = getResultFor(getActiveTarget());
        if (!res || !res.waveforms) return;
        const frac = audio.duration > 0 ? Math.min(1, getCurrentPlaybackTime() / audio.duration) : 0;
        ['dialog', 'effects', 'music'].forEach((k) => {
            drawWaveform(k, res.waveforms[k], frac);
        });
    }

    function getCurrentPlaybackTime() {
        if (!audio.playing || !audio.ctx) return audio.offset;
        const elapsed = audio.ctx.currentTime - audio.startedAt;
        return Math.min(audio.duration, audio.offset + elapsed);
    }

    function applyAudioGains() {
        if (!audio.ctx) return;
        const now = audio.ctx.currentTime;
        const isOrig = audio.abMode === 'original';

        if (audio.gains.original) {
            audio.gains.original.gain.setTargetAtTime(isOrig ? 1.0 : 0.0, now, 0.012);
        }
        ['dialog', 'effects', 'music'].forEach((stem) => {
            const g = audio.gains[stem];
            if (!g) return;
            let active = !isOrig;
            if (active) {
                if (audio.solo) {
                    active = audio.solo === stem;
                } else {
                    active = !audio.muted[stem];
                }
            }
            g.gain.setTargetAtTime(active ? 1.0 : 0.0, now, 0.012);
        });
        updateVideoBadge();
    }

    function syncLaneVisuals() {
        document.querySelectorAll('.stem-lane').forEach((lane) => {
            const stem = lane.dataset.stem;
            const isOrig = audio.abMode === 'original';
            const muted = !isOrig && (audio.solo ? audio.solo !== stem : audio.muted[stem]);
            lane.classList.toggle('muted', muted);

            const mBtn = lane.querySelector('.mute-btn');
            const sBtn = lane.querySelector('.solo-btn');
            mBtn.classList.toggle('active', !isOrig && audio.muted[stem]);
            sBtn.classList.toggle('active', !isOrig && audio.solo === stem);
        });
        setSegmentedActive('abSegmented', 'mode', audio.abMode);
        updateVideoBadge();
    }

    function stopPlayback(resetOffset = false) {
        if (audio.rafId) {
            cancelAnimationFrame(audio.rafId);
            audio.rafId = null;
        }
        if (audio.playing) {
            audio.offset = getCurrentPlaybackTime();
            Object.values(audio.sources).forEach((src) => {
                try { src.stop(); } catch (_) {}
            });
            audio.sources = {};
            audio.playing = false;
        }
        if (resetOffset) audio.offset = 0;

        if (!videoStage.hidden) {
            videoPreview.pause();
            videoStage.classList.remove('is-playing');
            if (resetOffset) {
                try { videoPreview.currentTime = 0; } catch (_) {}
            }
        }

        playIcon.hidden = false;
        pauseIcon.hidden = true;
        timeReadout.textContent = `${fmtTime(audio.offset)} / ${fmtTime(audio.duration)}`;
        redrawAllWaveforms();
    }

    function startPlayback(fromSec = null) {
        if (!audio.ctx || !audio.buffers.original) return;
        if (audio.ctx.state === 'suspended') audio.ctx.resume();

        stopPlayback(false);
        if (fromSec !== null) audio.offset = Math.max(0, Math.min(audio.duration, fromSec));
        if (audio.offset >= audio.duration - 0.02) audio.offset = 0;

        audio.sources = {};
        audio.gains = {};

        ['original', 'dialog', 'effects', 'music'].forEach((key) => {
            const buf = audio.buffers[key];
            if (!buf) return;
            const src = audio.ctx.createBufferSource();
            src.buffer = buf;
            const gain = audio.ctx.createGain();
            src.connect(gain);
            gain.connect(audio.ctx.destination);
            audio.sources[key] = src;
            audio.gains[key] = gain;
        });

        applyAudioGains();
        const startAt = audio.ctx.currentTime + 0.015;
        Object.values(audio.sources).forEach((src) => src.start(startAt, audio.offset));
        audio.startedAt = startAt;
        audio.playing = true;
        playIcon.hidden = true;
        pauseIcon.hidden = false;

        // Sync muted video player to exact Web Audio position
        if (!videoStage.hidden) {
            videoPreview.muted = true;
            try { videoPreview.currentTime = audio.offset; } catch (_) {}
            videoPreview.play().catch(() => {});
            videoStage.classList.add('is-playing');
        }

        const tick = () => {
            if (!audio.playing) return;
            const t = getCurrentPlaybackTime();
            if (t >= audio.duration) {
                stopPlayback(true);
                return;
            }
            // Gently keep video locked if it drifts >120ms
            if (!videoStage.hidden && !videoPreview.paused && Math.abs(videoPreview.currentTime - t) > 0.12) {
                try { videoPreview.currentTime = t; } catch (_) {}
            }
            timeReadout.textContent = `${fmtTime(t)} / ${fmtTime(audio.duration)}`;
            redrawAllWaveforms();
            audio.rafId = requestAnimationFrame(tick);
        };
        audio.rafId = requestAnimationFrame(tick);
    }

    function togglePlayOrVideo() {
        const res = getResultFor(getActiveTarget());
        if (res && audio.buffers.original) {
            if (audio.playing) stopPlayback(false);
            else startPlayback();
            return;
        }
        // Before separation: play/pause the raw video clip with sound
        if (!videoStage.hidden) {
            videoPreview.muted = false;
            if (videoPreview.paused) {
                videoPreview.play().catch(() => {});
                videoStage.classList.add('is-playing');
            } else {
                videoPreview.pause();
                videoStage.classList.remove('is-playing');
            }
        }
    }

    async function loadPreviewForActiveTarget() {
        stopPlayback(true);
        const t = getActiveTarget();
        const res = getResultFor(t);
        const key = fileKey(t);

        syncVideoElementForTarget(t, Boolean(res));

        if (!res || !res.previews) {
            studioEmpty.hidden = false;
            studioActive.hidden = true;
            updateButtons();
            return;
        }

        studioEmpty.hidden = true;
        studioActive.hidden = false;
        audio.duration = res.duration || 0;
        timeReadout.textContent = `0:00.0 / ${fmtTime(audio.duration)}`;
        syncLaneVisuals();
        redrawAllWaveforms();
        updateButtons();

        if (audio.loadedFileKey === key && audio.buffers.original) return;

        if (!audio.ctx) {
            audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        audio.buffers = {};
        audio.loadedFileKey = key;

        for (const stemKey of ['original', 'dialog', 'effects', 'music']) {
            const p = res.previews[stemKey];
            if (!p) continue;
            const raw = await window.stemAPI.readAudioFile(p);
            if (!raw) continue;
            const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
            try {
                audio.buffers[stemKey] = await audio.ctx.decodeAudioData(ab);
                if (stemKey === 'original' && audio.buffers[stemKey].duration) {
                    audio.duration = audio.buffers[stemKey].duration;
                    timeReadout.textContent = `0:00.0 / ${fmtTime(audio.duration)}`;
                }
            } catch (_) {}
        }
    }

    // -----------------------------------------------------------------------
    // Separation & Apply Workflow
    // -----------------------------------------------------------------------
    async function runWorkflow(autoApply) {
        if (state.running) return;
        const stems = Array.from(state.selectedStems);
        if (state.targets.length === 0 || stems.length === 0) return;

        stopPlayback(false);
        state.running = true;
        updateButtons();
        logContent.textContent = '';

        const total = state.targets.length;
        let okCount = 0;
        let lastError = '';

        try {
            for (let i = 0; i < total; i++) {
                const target = state.targets[i];
                const outdir = state.nextToClip ? target.dirPath : state.customFolder;
                if (!outdir) {
                    lastError = 'Choose an output folder first.';
                    setStatus(lastError, 0);
                    break;
                }

                const cached = getResultFor(target);
                const canReuseCached = autoApply && cached && cached.stagedStems &&
                    stems.every((s) => cached.stagedStems[s]);

                if (canReuseCached) {
                    appendLog(`=== [${i + 1}/${total}] ${target.name} (using previewed stems) ===`);
                    const ok = await applyTarget(target, cached, stems, outdir);
                    if (ok) okCount++;
                    continue;
                }

                appendLog(`=== [${i + 1}/${total}] ${target.name} ===`);
                setStatus(`[${i + 1}/${total}] Separating ${target.name}...`, 2);

                const sepRes = await window.stemAPI.separate({
                    inputPath: target.filePath,
                    outdir,
                    stems,
                    quality: state.quality,
                    device: state.device,
                    stageOnly: !autoApply
                });

                if (!sepRes.ok) {
                    lastError = sepRes.error || 'Separation failed.';
                    appendLog(`Error: ${lastError}`);
                    setStatus(`Error: ${lastError}`, 0);
                    logDrawer.classList.add('open');
                    logContent.hidden = false;
                    continue;
                }

                state.results.set(fileKey(target), sepRes.result);
                for (const [k, p] of Object.entries(sepRes.result.outputs || {})) {
                    appendLog(`Saved [${k}]: ${p}`);
                }

                if (autoApply) {
                    const ok = await applyTarget(target, sepRes.result, stems, outdir);
                    if (!ok) continue;
                }

                okCount++;
            }

            renderSelectedClip();
            await loadPreviewForActiveTarget();
            if (okCount === 0) {
                setStatus(`Error: ${lastError || 'Separation failed.'}`, 0);
            } else {
                setStatus(
                    autoApply
                        ? `Done — ${okCount}/${total} clip${total > 1 ? 's' : ''} applied to Resolve.`
                        : `Preview ready — audition stems above, then click Apply to Timeline (instant).`,
                    100
                );
            }
        } finally {
            state.running = false;
            updateButtons();
        }
    }

    async function applyTarget(target, sepResult, stems, outdir) {
        setStatus(`Applying ${target.name} to DaVinci Resolve...`, 96);
        const res = await window.stemAPI.applyToTimeline({
            targetId: target.id,
            stems,
            outputs: sepResult.outputs || {},
            stagedStems: sepResult.stagedStems || {},
            outdir,
            placeOnTimeline: state.placeOnTimeline,
            replaceOriginal: state.replaceOriginal,
            replaceMode: state.replaceMode,
            muteMusic: state.muteMusic
        });
        (res.logs || []).forEach(appendLog);
        if (!res.ok) {
            appendLog(`Apply error: ${res.message}`);
            setStatus(`Apply failed: ${res.message}`, 0);
            return false;
        }
        setStatus(`Applied ${target.name} to Resolve.`, 100);
        return true;
    }

    // -----------------------------------------------------------------------
    // Event Wiring
    // -----------------------------------------------------------------------
    window.stemAPI.onEngineEvent((evt) => {
        if (evt.type === 'progress') {
            setStatus(evt.message, evt.percent);
            appendLog(`[${String(Math.round(evt.percent)).padStart(3, ' ')}%] ${evt.message}`);
        } else if (evt.type === 'log' || evt.type === 'done') {
            if (evt.message) appendLog(evt.message);
        }
    });

    wireSegmented('sourceSegmented', (val) => {
        state.sourceMode = val;
        state.lastSig = '';
        refreshSelection(false);
    });

    $('refreshBtn').addEventListener('click', () => {
        state.lastSig = '';
        refreshSelection(false);
    });

    wireSegmented('presetSegmented', (preset) => {
        state.preset = preset;
        if (PRESETS[preset]) {
            state.selectedStems = new Set(PRESETS[preset]);
            syncStemPills();
            updateButtons();
        }
    });

    document.querySelectorAll('.stem-pill').forEach((pill) => {
        pill.addEventListener('click', () => {
            const stem = pill.dataset.stem;
            if (state.selectedStems.has(stem)) {
                if (state.selectedStems.size > 1) state.selectedStems.delete(stem);
            } else {
                state.selectedStems.add(stem);
            }
            const sorted = Array.from(state.selectedStems).sort().join(',');
            let matched = 'custom';
            for (const [k, arr] of Object.entries(PRESETS)) {
                if ([...arr].sort().join(',') === sorted) { matched = k; break; }
            }
            state.preset = matched;
            setSegmentedActive('presetSegmented', 'preset', matched);
            syncStemPills();
            updateButtons();
        });
    });

    chkPlaceTimeline.addEventListener('change', () => {
        state.placeOnTimeline = chkPlaceTimeline.checked;
        syncControlVisibility();
    });

    chkReplaceAudio.addEventListener('change', () => {
        state.replaceOriginal = chkReplaceAudio.checked;
        syncControlVisibility();
    });

    wireSegmented('replaceModeSegmented', (val) => { state.replaceMode = val; });
    chkMuteMusic.addEventListener('change', () => { state.muteMusic = chkMuteMusic.checked; });

    chkNextToClip.addEventListener('change', () => {
        state.nextToClip = chkNextToClip.checked;
        syncControlVisibility();
    });

    $('browseBtn').addEventListener('click', async () => {
        const picked = await window.stemAPI.pickFolder();
        if (picked) {
            state.customFolder = picked;
            customFolderInput.value = picked;
        }
    });

    wireSegmented('qualitySegmented', (val) => { state.quality = val; });
    wireSegmented('deviceSegmented', (val) => { state.device = val; });

    // Transport, Video Click & Stem Mixer Controls
    playBtn.addEventListener('click', togglePlayOrVideo);
    videoStage.addEventListener('click', togglePlayOrVideo);
    videoPreview.addEventListener('ended', () => {
        videoStage.classList.remove('is-playing');
    });

    wireSegmented('abSegmented', (mode) => {
        audio.abMode = mode;
        if (mode === 'no_music') {
            audio.solo = null;
            audio.muted = { dialog: false, effects: false, music: true };
        }
        syncLaneVisuals();
        applyAudioGains();
    });

    document.querySelectorAll('.mute-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const stem = btn.dataset.stem;
            if (audio.abMode === 'original') {
                audio.abMode = 'custom';
                audio.muted = { dialog: false, effects: false, music: false };
            } else {
                audio.abMode = 'custom';
            }
            audio.solo = null;
            audio.muted[stem] = !audio.muted[stem];
            syncLaneVisuals();
            applyAudioGains();
        });
    });

    document.querySelectorAll('.solo-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const stem = btn.dataset.stem;
            audio.abMode = 'custom';
            audio.solo = audio.solo === stem ? null : stem;
            syncLaneVisuals();
            applyAudioGains();
        });
    });

    document.querySelectorAll('.wave-canvas').forEach((canvas) => {
        canvas.addEventListener('click', (e) => {
            if (!audio.duration) return;
            const rect = canvas.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const targetSec = frac * audio.duration;
            if (audio.playing) {
                startPlayback(targetSec);
            } else {
                audio.offset = targetSec;
                if (!videoStage.hidden) {
                    try { videoPreview.currentTime = targetSec; } catch (_) {}
                }
                timeReadout.textContent = `${fmtTime(audio.offset)} / ${fmtTime(audio.duration)}`;
                redrawAllWaveforms();
            }
        });
    });

    // Spacebar to toggle playback
    window.addEventListener('keydown', (e) => {
        if (e.code === 'Space' && document.activeElement.tagName !== 'INPUT') {
            if (!studioActive.hidden || !videoStage.hidden) {
                e.preventDefault();
                togglePlayOrVideo();
            }
        }
    });

    // Log drawer
    $('logToggle').addEventListener('click', () => {
        const open = logDrawer.classList.toggle('open');
        logContent.hidden = !open;
    });

    // Primary / Secondary / Cancel buttons
    previewOnlyBtn.addEventListener('click', () => runWorkflow(false));
    primaryActionBtn.addEventListener('click', () => runWorkflow(true));
    cancelBtn.addEventListener('click', () => {
        window.stemAPI.cancelSeparation();
        setStatus('Cancelling...');
    });

    window.addEventListener('resize', redrawAllWaveforms);
    window.addEventListener('focus', () => refreshSelection(true));

    // Boot + Live Auto-Sync polling
    syncStemPills();
    syncControlVisibility();
    refreshSelection(false);
    setInterval(() => refreshSelection(true), POLL_INTERVAL_MS);
})();
