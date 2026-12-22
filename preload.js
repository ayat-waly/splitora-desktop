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
  reelsAiGet: () => ipcRenderer.invoke('reels-ai-get'),
  reelsAiSet: (o) => ipcRenderer.invoke('reels-ai-set', o),
  reelsAiModels: (o) => ipcRenderer.invoke('reels-ai-models', o),
  reelsAiAuto: () => ipcRenderer.invoke('reels-ai-auto'),
  reelsAiKeyAdd: (o) => ipcRenderer.invoke('reels-ai-key-add', o),
  reelsAiKeyUpdate: (o) => ipcRenderer.invoke('reels-ai-key-update', o),
  reelsAiKeyRemove: (id) => ipcRenderer.invoke('reels-ai-key-remove', id),
  reelsAiKeyOrder: (ids) => ipcRenderer.invoke('reels-ai-key-order', ids),
  reelsAiScene: (o) => ipcRenderer.invoke('reels-ai-scene', o),
  reelsAiPaint: (o) => ipcRenderer.invoke('reels-ai-paint', o),
  onReelsPaintStep: (cb) => ipcRenderer.on('reels-paint-step', (_e, m) => cb(m)),
  reelsStyleIndex: () => ipcRenderer.invoke('reels-style-index'),
  reelsStyleRecipe: (id) => ipcRenderer.invoke('reels-style-recipe', id),
  reelsExportBegin: (o) => ipcRenderer.invoke('reels-export-begin', o),
  reelsExportFrame: (buf) => ipcRenderer.invoke('reels-export-frame', buf),
  reelsExportEnd: () => ipcRenderer.invoke('reels-export-end'),
  reelsExportCancel: () => ipcRenderer.invoke('reels-export-cancel'),
  reelsShowFile: (f) => ipcRenderer.invoke('reels-show-file', f),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  onWhisperModelProgress: (cb) => {
    ipcRenderer.removeAllListeners('whisper-model-progress');
    ipcRenderer.on('whisper-model-progress', (_e, ratio) => cb(ratio));
  }
});
