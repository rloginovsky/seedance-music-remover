// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Roman Loginovskiy — Seedance Music Remover

const { contextBridge, ipcRenderer } = require('electron/renderer');

contextBridge.exposeInMainWorld('stemAPI', {
    scanSelection: (sourceMode) => ipcRenderer.invoke('resolve:scanSelection', sourceMode),
    applyToTimeline: (payload) => ipcRenderer.invoke('resolve:applyToTimeline', payload),
    pickFolder: () => ipcRenderer.invoke('resolve:pickFolder'),
    separate: (opts) => ipcRenderer.invoke('engine:separate', opts),
    cancelSeparation: () => ipcRenderer.invoke('engine:cancel'),
    readAudioFile: (filePath) => ipcRenderer.invoke('audio:readFile', filePath),
    onEngineEvent: (cb) => {
        const handler = (_event, data) => cb(data);
        ipcRenderer.on('engine:event', handler);
        return () => ipcRenderer.removeListener('engine:event', handler);
    }
});
