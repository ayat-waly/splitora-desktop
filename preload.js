const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('splitora', {
  pickVideo: () => ipcRenderer.invoke('pick-video'),
  probe: (file) => ipcRenderer.invoke('probe', file),
  genThumbstrip: (input, duration, count) => ipcRenderer.invoke('gen-thumbstrip', { input, duration, count }),
  genWaveform: (input, points) => ipcRenderer.invoke('gen-waveform', { input, points }),
  pickSrt: () => ipcRenderer.invoke('pick-srt'),
  captionFonts: () => ipcRenderer.invoke('caption-fonts'),
  importCaptionFont: () => ipcRenderer.invoke('import-caption-font'),
  readCaptions: (file) => ipcRenderer.invoke('read-captions', file),
  saveCaptions: (cues) => ipcRenderer.invoke('save-captions', cues),
  pickOutDir: () => ipcRenderer.invoke('pick-outdir'),
  defaultOutDir: () => ipcRenderer.invoke('default-outdir'),
  split: (opts) => ipcRenderer.invoke('split', opts),
  cancel: () => ipcRenderer.invoke('cancel-split'),
  openFolder: (dir) => ipcRenderer.invoke('open-folder', dir),
  openFile: (f) => ipcRenderer.invoke('open-file', f),
  onProgress: (cb) => {
    ipcRenderer.removeAllListeners('split-progress');
    ipcRenderer.on('split-progress', (_e, ratio) => cb(ratio));
  },
  saveTempPng: (dataUrl) => ipcRenderer.invoke('save-temp-png', dataUrl),
  pickImage: () => ipcRenderer.invoke('pick-image'),
  urlInfo: (url) => ipcRenderer.invoke('url-info', url),
  urlDownload: (url) => ipcRenderer.invoke('url-download', url),
  urlDownloadDirectory: () => ipcRenderer.invoke('url-download-directory'),
  openDownloads: () => ipcRenderer.invoke('open-downloads'),
  cancelDownload: () => ipcRenderer.invoke('cancel-download'),
  licenseStatus: () => ipcRenderer.invoke('license-status'),
  licenseActivate: (key) => ipcRenderer.invoke('license-activate', key),
  onUrlProgress: (cb) => {
    ipcRenderer.removeAllListeners('url-progress');
    ipcRenderer.on('url-progress', (_e, ratio) => cb(ratio));
  },
  // drag & drop: resolve the real filesystem path of a dropped File
  pathOf: (file) => { try { return webUtils.getPathForFile(file); } catch (_) { return file.path || null; } },

  // Whisper: توليد ترجمة تلقائي محلياً
  whisperStatus: () => ipcRenderer.invoke('whisper-status'),
  whisperDownloadModel: (size) => ipcRenderer.invoke('whisper-download-model', size),
  cancelWhisperModelDownload: () => ipcRenderer.invoke('cancel-whisper-model-download'),
  whisperTranscribe: (input, model, language) => ipcRenderer.invoke('whisper-transcribe', { input, model, language }),
  cancelWhisper: () => ipcRenderer.invoke('cancel-whisper'),
  // Reels studio
  reelsStyleIndex: () => ipcRenderer.invoke('reels-style-index'),
  reelsExportBegin: (o) => ipcRenderer.invoke('reels-export-begin', o),
  reelsExportFrame: (buf) => ipcRenderer.invoke('reels-export-frame', buf),
  reelsExportEnd: () => ipcRenderer.invoke('reels-export-end'),
  reelsExportCancel: () => ipcRenderer.invoke('reels-export-cancel'),
  reelsShowFile: (f) => ipcRenderer.invoke('reels-show-file', f),
  // the smart director (keys never come back to the page)
  directorStatus: () => ipcRenderer.invoke('director-status'),
  directorAdd: (key) => ipcRenderer.invoke('director-add', key),
  directorClip: (take) => ipcRenderer.invoke('director-clip', !!take),
  directorRemove: (id) => ipcRenderer.invoke('director-remove', id),
  directorAsk: (o) => ipcRenderer.invoke('director-ask', o),
  directorOpen: (kind) => ipcRenderer.invoke('director-open', kind),
  onDirectorSwitch: (cb) => {
    ipcRenderer.removeAllListeners('director-switch');
    ipcRenderer.on('director-switch', () => cb());
  },
  onWhisperModelProgress: (cb) => {
    ipcRenderer.removeAllListeners('whisper-model-progress');
    ipcRenderer.on('whisper-model-progress', (_e, ratio) => cb(ratio));
  }
});
