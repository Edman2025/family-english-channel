(function () {
  if (window.electronAPI) return;

  const progressHandlers = new Set();

  async function api(path, options = {}) {
    const resp = await fetch('/api/' + path, {
      method: options.method || 'GET',
      headers: options.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
      body: options.body instanceof FormData ? options.body : options.body ? JSON.stringify(options.body) : undefined
    });
    const text = await resp.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch (_) {
      throw new Error(`服务端返回的不是 JSON（HTTP ${resp.status}）：${text.slice(0, 160)}`);
    }
    if (!resp.ok || data.ok === false) throw new Error(data.error || `HTTP ${resp.status}`);
    return data.data === undefined ? data : data.data;
  }

  function fileUrl(filePath) {
    if (!filePath) return '';
    if (/^(https?:|data:|blob:|\/api\/file)/.test(filePath)) return filePath;
    return `/api/file?path=${encodeURIComponent(filePath)}`;
  }

  function triggerDownload(url, filename = '') {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    if (filename) a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1000);
  }

  function downloadGeneratedAsset(result) {
    if (!result?.browserLocalOnly) return result;
    triggerDownload(result.downloadUrl || result.filePath || result.sourceUrl, result.filename || '');
    return result;
  }

  function downloadServerFileAndDelete(filePath) {
    if (!filePath) return;
    triggerDownload(`/api/file?path=${encodeURIComponent(filePath)}&download=1&delete=1`);
  }

  function chooseFile({ accept, asDataUrl = false }) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (!file) return resolve('');
        if (!asDataUrl) return resolve(file);
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      input.click();
    });
  }

  window.electronAPI = {
    isWeb: true,
    fileUrl,
    generateAudio: async (episode, script, voices) => {
      progressHandlers.forEach(fn => fn({ percent: 5, line: '已提交网页端音频生成任务...' }));
      const result = await api('generate-audio', { method: 'POST', body: { episode, script, voices } });
      progressHandlers.forEach(fn => fn({ percent: 100, line: '音频生成完成。' }));
      return result;
    },
    generateScript: (options) => api('generate-script', { method: 'POST', body: options }),
    generateLyrics: (options) => api('generate-lyrics', { method: 'POST', body: options }),
    generateMusic: async (options) => downloadGeneratedAsset(await api('generate-music', { method: 'POST', body: { ...options, storeOnServer: false } })),
    generateImageAsset: async (options) => downloadGeneratedAsset(await api('generate-image-asset', { method: 'POST', body: { ...options, storeOnServer: false } })),
    generateVideoAsset: (options) => api('generate-video-asset', { method: 'POST', body: options }),
    cancelGeneration: () => Promise.resolve(false),
    openFile: (path) => window.open(fileUrl(path), '_blank'),
    openFolder: () => alert('网页端文件会保存到浏览器默认下载目录，请在本地电脑的“下载”文件夹中查看。'),
    deleteFile: (path) => api('delete-file', { method: 'POST', body: { path } }),
    downloadGeneratedAsset,
    downloadServerFileAndDelete,
    cleanupWebEpisodeTemp: (episode) => api('cleanup-web-episode-temp', { method: 'POST', body: { episode } }),
    deleteEpisode: (episode) => api('delete-episode', { method: 'POST', body: { episode } }),
    getOutputDir: () => Promise.resolve('浏览器默认下载目录（本地电脑）'),
    getInputDir: () => api('get-input-dir'),
    getMusicDir: () => api('get-music-dir'),
    getImageDir: () => api('get-image-dir'),
    getVideoDir: () => api('get-video-dir'),
    getSystemStatus: () => api('get-system-status'),
    listEpisodes: () => api('list-episodes'),
    listMusicAssets: () => api('list-music-assets'),
    listImageAssets: () => api('list-image-assets'),
    listVideoAssets: () => api('list-video-assets'),
    getSettings: () => api('settings'),
    saveSettings: (settings) => api('settings', { method: 'POST', body: settings }),
    testModelConnection: (settings) => api('test-model-connection', { method: 'POST', body: settings }),
    testTextModelConnection: (settings) => api('test-text-model-connection', { method: 'POST', body: settings }),
    testLyricsConnection: (settings) => api('test-lyrics-connection', { method: 'POST', body: settings }),
    testMusicConnection: (settings) => api('test-music-connection', { method: 'POST', body: settings }),
    testImageConnection: (settings) => api('test-image-connection', { method: 'POST', body: settings }),
    testVideoConnection: (settings) => api('test-video-connection', { method: 'POST', body: settings }),
    testMiniMaxCapability: (settings, capability) => api('test-minimax-capability', { method: 'POST', body: { settings, capability } }),
    previewVoice: (settings, options) => api('preview-voice', { method: 'POST', body: { settings, options } }),
    selectVoiceCloneAudio: async () => '',
    selectVideoReferenceImage: () => chooseFile({ accept: 'image/png,image/jpeg,image/webp', asDataUrl: true }),
    selectCopywritingMedia: async () => {
      alert('网页端暂不支持直接读取本地音视频路径；请在桌面端使用文案提取。');
      return '';
    },
    cloneVoice: () => Promise.reject(new Error('该功能已下线。')),
    generateVoxCpmVoice: () => Promise.reject(new Error('VoxCPM2 需要本地 Python/GPU 环境，请在桌面端使用。')),
    extractCopywriting: () => Promise.reject(new Error('网页端暂不支持本地音视频文案提取，请使用桌面端。')),
    saveDialog: () => Promise.resolve(''),
    getAppVersion: () => api('version'),
    onProgress: (callback) => {
      progressHandlers.add(callback);
      return () => progressHandlers.delete(callback);
    }
  };
})();
