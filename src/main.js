const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');

let win;

// ─── Paths ────────────────────────────────────────────────────────
// isDev = dev mode (npm start)
// !isDev = packaged .app
const isDev = !app.isPackaged;

const APP_ROOT = isDev
  ? path.join(__dirname, '..')                 // → project root
  : process.resourcesPath;                     // → Contents/Resources/

const USER_DATA_DIR = isDev
  ? path.join(APP_ROOT, 'family_english_audio')             // → family_english_audio/
  : path.join(app.getPath('documents'), 'FamilyEnglishChannel'); // → ~/Documents/FamilyEnglishChannel/

const PYTHON_SCRIPT = isDev
  ? path.join(APP_ROOT, 'scripts', 'generate_audio.py')
  : path.join(APP_ROOT, 'scripts', 'generate_audio.py');    // extraResources
const TRANSCRIBE_SCRIPT = isDev
  ? path.join(APP_ROOT, 'scripts', 'transcribe_media.py')
  : path.join(APP_ROOT, 'scripts', 'transcribe_media.py');
const VOXCPM_SCRIPT = isDev
  ? path.join(APP_ROOT, 'scripts', 'voxcpm_clone.py')
  : path.join(APP_ROOT, 'scripts', 'voxcpm_clone.py');

const SETTINGS_PATH  = path.join(USER_DATA_DIR, 'settings.json');
const OUTPUT_DIR     = path.join(USER_DATA_DIR, 'output');
const INPUT_DIR      = path.join(USER_DATA_DIR, 'input');
const SEGMENTS_DIR   = path.join(USER_DATA_DIR, 'segments');
const MUSIC_DIR      = path.join(USER_DATA_DIR, 'music');
const IMAGE_DIR      = path.join(USER_DATA_DIR, 'images');
const VIDEO_DIR      = path.join(USER_DATA_DIR, 'videos');
const PREVIEW_DIR    = path.join(USER_DATA_DIR, 'previews');
const COPY_DIR       = path.join(USER_DATA_DIR, 'copywriting');
const VOXCPM_DIR     = path.join(USER_DATA_DIR, 'voxcpm');

function defaultSettings() {
  return {
    apiKey: '',
    apiBaseUrl: 'https://ai.xunlian.co/v1',
    textApiBaseUrl: 'https://ai.xunlian.co/v1',
    musicApiBaseUrl: 'https://ai.xunlian.co/v1',
    imageApiBaseUrl: 'https://ai.xunlian.co/v1',
    videoApiBaseUrl: 'https://ai.xunlian.co/v1',
    voiceCloneApiBaseUrl: '',
    voiceCloneApiKey: '',
    groupId: '2029875280952168810',
    model: 'speech-2.8-hd',
    textModel: 'MiniMax-M2.7',
    musicModel: 'music-2.6',
    imageModel: 'image-01',
    videoModel: 'MiniMax-Hailuo-2.3',
    voxcpm: {
      modelId: 'openbmb/VoxCPM-0.5B',
      device: 'auto',
      cacheDir: '',
      cfgValue: 2.0,
      inferenceTimesteps: 10,
      denoise: false,
      normalize: false,
      noOptimize: false,
      localFilesOnly: false
    },
    customVoices: [],
    voices: {
      mom:   { voiceId: 'English_CalmWoman', speed: 0.93, pause: 300 },
      dyson: { voiceId: 'clever_boy',        speed: 0.96, pause: 280 },
      dane:  { voiceId: 'cute_boy',           speed: 0.86, pause: 350 }
    }
  };
}

function readSettings() {
  const settings = fs.existsSync(SETTINGS_PATH)
    ? { ...defaultSettings(), ...JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8')) }
    : defaultSettings();
  const apiBaseUrl = settings.apiBaseUrl || 'https://ai.xunlian.co/v1';
  const musicModel = normalizeMusicModel(settings.musicModel);
  return {
    ...settings,
    apiBaseUrl,
    textApiBaseUrl: apiBaseUrl,
    musicApiBaseUrl: apiBaseUrl,
    imageApiBaseUrl: apiBaseUrl,
    videoApiBaseUrl: apiBaseUrl,
    musicModel,
    voiceCloneApiBaseUrl: '',
    voiceCloneApiKey: ''
  };
}

function normalizeMusicModel(model) {
  const value = String(model || '').trim();
  if (!value || value === 'music-2.5') return 'music-2.6';
  return value;
}

function publicSettings(settings = readSettings()) {
  const { apiKey, voiceCloneApiKey, ...rest } = settings;
  return { ...rest, hasApiKey: Boolean(apiKey) };
}

function findExecutable(name, extraCandidates = []) {
  const candidates = [
    ...extraCandidates,
    `/opt/homebrew/bin/${name}`,
    `/usr/local/bin/${name}`,
    `/usr/bin/${name}`,
    `/bin/${name}`
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function getSystemStatus() {
  return {
    ffmpeg: findExecutable('ffmpeg'),
    ffprobe: findExecutable('ffprobe'),
    ytdlp: findExecutable('yt-dlp'),
    python: getPythonCmd(),
    voxcpm: checkPythonModule('voxcpm'),
    soundfile: checkPythonModule('soundfile')
  };
}

function checkPythonModule(moduleName) {
  try {
    const result = spawnSync(getPythonCmd(), ['-c', `import ${moduleName}; print("ok")`], {
      encoding: 'utf8',
      timeout: 5000
    });
    return result.status === 0 ? 'installed' : '';
  } catch (_) {
    return '';
  }
}

function normalizeMiniMaxBaseUrl(value) {
  const raw = (value || 'https://api.minimaxi.com/v1').trim();
  if (!raw) return '';
  const url = new URL(raw);
  url.pathname = url.pathname.replace(/\/+$/, '');
  if (!url.pathname) url.pathname = '/v1';
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/+$/, '');
}

function isXunlianRelayUrl(value) {
  try {
    return new URL(value).hostname === 'ai.xunlian.co';
  } catch (_) {
    return false;
  }
}

function normalizeOpenAIBaseUrl(value) {
  const url = new URL((value || 'https://ai.xunlian.co').trim());
  url.pathname = url.pathname.replace(/\/+$/, '');
  if (!url.pathname || url.pathname === '/') url.pathname = '/v1';
  if (!url.pathname.endsWith('/v1')) url.pathname = `${url.pathname}/v1`;
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/+$/, '');
}

function relayEndpointModel(kind, model) {
  const raw = String(model || '').trim();
  const normalized = raw.toLowerCase();
  if (kind === 'speech') {
    if (normalized === 'speech-2.8-hd') return 'tts-1-hd';
    if (normalized.startsWith('tts-') || normalized.startsWith('gpt-audio-')) return raw;
  }
  if (kind === 'image') {
    if (normalized === 'image-01' || normalized === 'image-01-live') return 'gpt-image-2';
    if (normalized.startsWith('gpt-image-')) return raw;
  }
  if (kind === 'music') {
    if (normalized === 'music-2.6') return 'gpt-music-1';
    if (normalized === 'music-cover') return 'gpt-music-2';
    if (normalized === 'write_full_song') return 'gpt-music-1';
    if (normalized.startsWith('gpt-music-')) return raw;
  }
  if (kind === 'video') {
    if (normalized === 'minimax-hailuo-2.3-fast') return 'gpt-video-1-fast';
    if (normalized === 'minimax-hailuo-2.3') return 'gpt-video-1';
    if (normalized.startsWith('gpt-video-')) return raw;
  }
  return raw;
}

function safeName(value, fallback = 'asset') {
  return String(value || fallback)
    .trim()
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || fallback;
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

async function openAIBinaryRequest({ baseUrl, apiKey, pathName, body, featureName, timeoutMs = 180000 }) {
  const apiBaseUrl = normalizeOpenAIBaseUrl(baseUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let resp;
    try {
      resp = await fetch(`${apiBaseUrl}${pathName}`, {
        method: 'POST',
        signal: controller.signal,
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    } catch (err) {
      const detail = err.cause?.code ? `${err.cause.code}: ${err.cause.message}` : err.message;
      throw new Error(`${featureName} 中转站请求失败：${detail}。如果同一命令在 skill 里能跑通，请确认设置页保存的是同一个 API Key/分组。`);
    }
    const contentType = resp.headers.get('content-type') || '';
    const buffer = Buffer.from(await resp.arrayBuffer());
    if (!resp.ok) {
      const raw = buffer.toString('utf8');
      let data = {};
      try { data = JSON.parse(raw); } catch (_) {}
      const message = data?.error?.message || raw.slice(0, 200);
      const hint = relayRoutingHint(pathName, body?.model, message);
      if (/no available/i.test(message)) throw new Error(`中转站已识别 ${featureName} 接口，但当前 API Key/分组没有可用账号：${message}${hint}`);
      if (/requires an? .* model/i.test(message)) throw new Error(`中转站 ${featureName} 接口模型类型校验失败：${message}${hint}`);
      throw new Error(`HTTP ${resp.status}: ${message}`);
    }
    return { contentType, buffer };
  } finally {
    clearTimeout(timeout);
  }
}

function relayRoutingHint(pathName, model, message = '') {
  const pathValue = String(pathName || '');
  const modelValue = String(model || '');
  const text = String(message || '');
  const aliasByPath = [
    [/\/audio\/speech$/, 'tts-1-hd', 'speech-2.8-hd'],
    [/\/images\/generations$/, 'gpt-image-2', 'image-01'],
    [/\/music\/generations$/, 'gpt-music-1', 'music-2.6'],
    [/\/videos\/generations$/, 'gpt-video-1 / gpt-video-1-fast', 'MiniMax-Hailuo-2.3 / MiniMax-Hailuo-2.3-Fast']
  ].find(([pattern]) => pattern.test(pathValue));
  if (!aliasByPath) return '';
  const [, alias, nativeModel] = aliasByPath;
  if (/requires an? .* model/i.test(text)) {
    return `。中转站这个端点需要 OpenAI 风格别名，请在 sub2api 把 ${alias} 映射到 ${nativeModel}，或开放 MiniMax 原生路径。当前发送模型：${modelValue}`;
  }
  if (/no available/i.test(text)) {
    return `。请检查 sub2api 当前 Key/分组是否有可调度账号，并确认 ${alias} 已映射到 ${nativeModel}。`;
  }
  return '';
}

async function openAIJsonRequest({ baseUrl, apiKey, pathName, body, featureName, timeoutMs = 180000 }) {
  const { contentType, buffer } = await openAIBinaryRequest({ baseUrl, apiKey, pathName, body, featureName, timeoutMs });
  const raw = buffer.toString('utf8');
  let data = {};
  try { data = JSON.parse(raw); } catch (_) { throw new Error(`${featureName} 接口返回的不是 JSON（${contentType}）：${raw.slice(0, 180)}`); }
  return data;
}

async function openAIChatCompletion({ baseUrl, apiKey, model, messages, maxTokens = 1800, temperature = 0.7, timeoutMs = 120000 }) {
  const apiBaseUrl = normalizeOpenAIBaseUrl(baseUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${apiBaseUrl}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens, max_completion_tokens: maxTokens })
    });
    const raw = await resp.text();
    let data = {};
    try { data = JSON.parse(raw); } catch (_) { throw new Error(`接口返回的不是 JSON（HTTP ${resp.status}）：${raw.slice(0, 180)}`); }
    if (!resp.ok) {
      const message = data?.error?.message || raw.slice(0, 200);
      throw new Error(`HTTP ${resp.status}: ${message}`);
    }
    const content = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.message?.reasoning_content || data?.choices?.[0]?.text || '';
    if (!content) throw new Error('文本模型没有返回内容。');
    return { content, data };
  } finally {
    clearTimeout(timeout);
  }
}

function pickMediaFromJson(data) {
  const first = Array.isArray(data?.data) ? data.data[0] : data?.data;
  return first?.url || first?.download_url || first?.audio_url || first?.music_url || first?.video_url || first?.b64_json || first?.base64 ||
    data?.url || data?.download_url || data?.audio_url || data?.music_url || data?.video_url || data?.file_url ||
    data?.audio_base64 || data?.image_base64 || data?.video_base64 || data?.base64;
}

async function minimaxJsonRequest({ baseUrl, apiKey, pathName, body, timeoutMs = 120000 }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let resp;
    try {
      resp = await fetch(`${baseUrl}${pathName}`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });
    } catch (err) {
      const cause = err.cause;
      const detail = cause?.code ? `${cause.code}: ${cause.message}` : err.message;
      throw new Error(`无法连接到 ${baseUrl}。${detail}`);
    }

    const raw = await resp.text();
    let data = {};
    try {
      data = JSON.parse(raw);
    } catch (_) {
      throw new Error(`接口返回的不是 JSON（HTTP ${resp.status}）：${raw.slice(0, 180)}`);
    }

    if (!resp.ok) {
      const msg = data?.base_resp?.status_msg || data?.error?.message || raw.slice(0, 200);
      throw new Error(`HTTP ${resp.status}: ${msg}`);
    }

    const statusCode = data?.base_resp?.status_code;
    if (typeof statusCode === 'number' && statusCode !== 0) {
      throw new Error(data?.base_resp?.status_msg || `接口状态码 ${statusCode}`);
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function minimaxGetRequest({ baseUrl, apiKey, pathName, query = {}, timeoutMs = 120000 }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = new URL(`${baseUrl}${pathName}`);
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    });
    let resp;
    try {
      resp = await fetch(url.toString(), {
        method: 'GET',
        signal: controller.signal,
        headers: { Authorization: `Bearer ${apiKey}` }
      });
    } catch (err) {
      const cause = err.cause;
      const detail = cause?.code ? `${cause.code}: ${cause.message}` : err.message;
      throw new Error(`无法连接到 ${baseUrl}。${detail}`);
    }

    const raw = await resp.text();
    let data = {};
    try {
      data = JSON.parse(raw);
    } catch (_) {
      throw new Error(`接口返回的不是 JSON（HTTP ${resp.status}）：${raw.slice(0, 180)}`);
    }
    if (!resp.ok) {
      const msg = data?.base_resp?.status_msg || data?.error?.message || raw.slice(0, 200);
      throw new Error(`HTTP ${resp.status}: ${msg}`);
    }
    const statusCode = data?.base_resp?.status_code;
    if (typeof statusCode === 'number' && statusCode !== 0) {
      throw new Error(data?.base_resp?.status_msg || `接口状态码 ${statusCode}`);
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function minimaxUploadFile({ baseUrl, apiKey, filePath, purpose = 'voice_clone', timeoutMs = 120000 }) {
  const ext = path.extname(filePath).toLowerCase();
  if (!['.mp3', '.m4a', '.wav'].includes(ext)) {
    throw new Error('参考音频只支持 mp3、m4a 或 wav。');
  }
  const stat = fs.statSync(filePath);
  if (stat.size > 20 * 1024 * 1024) {
    throw new Error('参考音频不能超过 20MB。');
  }

  const mime = ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : 'audio/mpeg';
  const form = new FormData();
  form.append('purpose', purpose);
  form.append('file', new Blob([fs.readFileSync(filePath)], { type: mime }), path.basename(filePath));

  const uploadPaths = ['/files/upload', '/files'];
  const errors = [];
  for (const uploadPath of uploadPaths) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let resp;
    try {
      resp = await fetch(`${baseUrl}${uploadPath}`, {
        method: 'POST',
        signal: controller.signal,
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form
      });
    } catch (err) {
      clearTimeout(timeout);
      const cause = err.cause;
      const detail = cause?.code ? `${cause.code}: ${cause.message}` : err.message;
      throw new Error(`无法上传音频到 ${baseUrl}。${detail}`);
    }
    const raw = await resp.text();
    clearTimeout(timeout);
    let data = {};
    try {
      data = JSON.parse(raw);
    } catch (_) {
      if (resp.status === 404) {
        errors.push(`${uploadPath}: HTTP 404`);
        continue;
      }
      throw new Error(`上传接口返回的不是 JSON（HTTP ${resp.status}，${uploadPath}）：${raw.slice(0, 180)}`);
    }
    if (!resp.ok) {
      const msg = data?.base_resp?.status_msg || data?.error?.message || raw.slice(0, 200);
      if (resp.status === 404) {
        errors.push(`${uploadPath}: ${msg}`);
        continue;
      }
      throw new Error(`HTTP ${resp.status}: ${msg}`);
    }
    const statusCode = data?.base_resp?.status_code;
    if (typeof statusCode === 'number' && statusCode !== 0) {
      throw new Error(data?.base_resp?.status_msg || `接口状态码 ${statusCode}`);
    }
    const fileId = data?.file?.file_id || data?.data?.file?.file_id || data?.data?.file_id || data?.file_id;
    if (!fileId) throw new Error('上传成功但没有返回 file_id。');
    return fileId;
  }
  throw new Error(`当前中转站没有开放音色复刻文件上传接口（${errors.join('，')}）。需要在中转站转发 MiniMax 原生路径 /v1/files/upload 和 /v1/voice_clone 后，音色复刻才能完成。`);
}

function isVoiceCloneVideo(filePath) {
  return ['.mp4', '.mov', '.m4v'].includes(path.extname(filePath).toLowerCase());
}

function isVoiceCloneAudio(filePath) {
  return ['.mp3', '.m4a', '.wav'].includes(path.extname(filePath).toLowerCase());
}

function extractAudioForVoiceClone(filePath) {
  const status = getSystemStatus();
  if (!status.ffmpeg) {
    throw new Error('从视频提取音色需要先安装 ffmpeg。');
  }
  const targetPath = path.join(PREVIEW_DIR, `${Date.now()}_${safeName(path.basename(filePath, path.extname(filePath)))}_voice_clone.mp3`);
  ensureDir(path.dirname(targetPath));
  const args = [
    '-y',
    '-i', filePath,
    '-vn',
    '-ac', '1',
    '-ar', '32000',
    '-b:a', '128k',
    '-t', '300',
    targetPath
  ];
  const result = spawnSync(status.ffmpeg, args, { encoding: 'utf8' });
  if (result.status !== 0 || !fs.existsSync(targetPath)) {
    throw new Error(`从视频提取音频失败：${result.stderr || result.error?.message || `Exit ${result.status}`}`);
  }
  return targetPath;
}

function prepareVoiceCloneReference(filePath) {
  if (isVoiceCloneAudio(filePath)) return { uploadPath: filePath, sourceType: 'audio' };
  if (isVoiceCloneVideo(filePath)) {
    return { uploadPath: extractAudioForVoiceClone(filePath), sourceType: 'video' };
  }
  throw new Error('参考文件只支持 mp3、m4a、wav、mp4、mov 或 m4v。');
}

function extensionFromContentType(contentType) {
  const value = String(contentType || '').toLowerCase();
  if (value.includes('mp4')) return '.mp4';
  if (value.includes('quicktime')) return '.mov';
  if (value.includes('x-m4v')) return '.m4v';
  if (value.includes('mpeg') || value.includes('mp3')) return '.mp3';
  if (value.includes('wav')) return '.wav';
  if (value.includes('mp4a') || value.includes('m4a')) return '.m4a';
  return '';
}

async function downloadVoiceCloneReferenceUrl(sourceUrl) {
  let url;
  try {
    url = new URL(String(sourceUrl || '').trim());
  } catch (_) {
    throw new Error('视频链接格式不正确。');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('视频链接只支持 http 或 https。');
  }
  const resp = await fetch(url.toString(), {
    headers: { 'User-Agent': 'FamilyEnglishStudio/1.0' }
  });
  if (!resp.ok) throw new Error(`下载视频链接失败：HTTP ${resp.status}`);
  const contentLength = Number(resp.headers.get('content-length') || 0);
  if (contentLength > 500 * 1024 * 1024) {
    throw new Error('视频链接文件超过 500MB，请换成更短的参考片段。');
  }
  const contentType = resp.headers.get('content-type') || '';
  if (/text\/html|application\/json|text\/plain/i.test(contentType)) {
    throw new Error('视频链接不是可直接下载的音视频文件。请粘贴 mp4/mov/m4v/mp3/m4a/wav 直链，或只选择本地文件。');
  }
  const urlExt = path.extname(decodeURIComponent(url.pathname)).toLowerCase();
  const ext = ['.mp4', '.mov', '.m4v', '.mp3', '.m4a', '.wav'].includes(urlExt)
    ? urlExt
    : extensionFromContentType(contentType) || '.mp4';
  const targetPath = path.join(PREVIEW_DIR, `${Date.now()}_${safeName(path.basename(url.pathname || 'remote_video', urlExt || ext))}_remote${ext}`);
  ensureDir(path.dirname(targetPath));
  const buffer = Buffer.from(await resp.arrayBuffer());
  if (buffer.length > 500 * 1024 * 1024) {
    throw new Error('视频链接文件超过 500MB，请换成更短的参考片段。');
  }
  fs.writeFileSync(targetPath, buffer);
  return targetPath;
}

async function downloadCopywritingMediaUrl(sourceUrl) {
  let url;
  try {
    url = new URL(String(sourceUrl || '').trim());
  } catch (_) {
    throw new Error('视频链接格式不正确。');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('视频链接只支持 http 或 https。');
  }
  const directExt = path.extname(decodeURIComponent(url.pathname)).toLowerCase();
  if (!['.mp4', '.mov', '.m4v', '.mp3', '.m4a', '.wav'].includes(directExt)) {
    try {
      const platformPath = await downloadPlatformMediaUrl(url.toString(), COPY_DIR);
      if (platformPath) return platformPath;
    } catch (platformErr) {
      const chromePath = await downloadChromePageMediaUrl(url.toString(), COPY_DIR, platformErr);
      if (chromePath) return chromePath;
      throw platformErr;
    }
  }
  const resp = await fetch(url.toString(), {
    headers: { 'User-Agent': 'FamilyEnglishStudio/1.0' }
  });
  if (!resp.ok) throw new Error(`下载视频链接失败：HTTP ${resp.status}`);
  const contentLength = Number(resp.headers.get('content-length') || 0);
  if (contentLength > 1024 * 1024 * 1024) {
    throw new Error('视频链接文件超过 1GB，请换成更短的视频片段。');
  }
  const contentType = resp.headers.get('content-type') || '';
  if (/text\/html|application\/json|text\/plain/i.test(contentType)) {
    throw new Error('视频链接不是可直接下载的音视频文件。请粘贴 mp4/mov/m4v/mp3/m4a/wav 直链，或只选择本地文件。');
  }
  const urlExt = path.extname(decodeURIComponent(url.pathname)).toLowerCase();
  const ext = ['.mp4', '.mov', '.m4v', '.mp3', '.m4a', '.wav'].includes(urlExt)
    ? urlExt
    : extensionFromContentType(contentType) || '.mp4';
  const sourceName = safeName(path.basename(url.pathname || 'remote_video', urlExt || ext), 'remote_video');
  const targetPath = path.join(COPY_DIR, `${Date.now()}_${sourceName}_remote${ext}`);
  ensureDir(path.dirname(targetPath));
  const buffer = Buffer.from(await resp.arrayBuffer());
  if (buffer.length > 1024 * 1024 * 1024) {
    throw new Error('视频链接文件超过 1GB，请换成更短的视频片段。');
  }
  fs.writeFileSync(targetPath, buffer);
  return targetPath;
}

function downloadPlatformMediaUrl(sourceUrl, outputDir) {
  const status = getSystemStatus();
  if (!status.ytdlp) return '';
  ensureDir(outputDir);
  const candidates = expandPlatformMediaUrls(sourceUrl);
  const errors = [];
  for (const candidate of candidates) {
    for (const cookieBrowser of ['', 'chrome', 'safari']) {
      const outputTemplate = path.join(outputDir, `${Date.now()}_platform_%(extractor_key)s_%(id)s.%(ext)s`);
      const args = [
        '--no-playlist',
        '--no-warnings',
        '--newline',
        '--force-overwrites',
        '--merge-output-format', 'mp4',
        '-f', 'bv*+ba/best',
        '-o', outputTemplate
      ];
      if (cookieBrowser) args.push('--cookies-from-browser', cookieBrowser);
      args.push(candidate);
      const result = spawnSync(status.ytdlp, args, {
        encoding: 'utf8',
        timeout: 180000,
        maxBuffer: 1024 * 1024 * 4
      });
      if (result.status !== 0) {
        const detail = String(result.stderr || result.stdout || result.error?.message || '').trim().slice(0, 500);
        errors.push(`${cookieBrowser || 'no-cookies'} ${candidate}: ${detail || `Exit ${result.status}`}`);
        continue;
      }
      const media = findRecentPlatformDownload(outputDir);
      if (media) return media;
    }
  }
  throw new Error(`解析/下载平台视频失败：${errors.join(' | ').slice(0, 900)}。如果是抖音，请先在 Chrome/Safari 打开并播放一次该视频，或复制单条视频的分享链接。`);
}

function expandPlatformMediaUrls(sourceUrl) {
  const urls = [];
  const add = value => {
    if (value && !urls.includes(value)) urls.push(value);
  };
  add(sourceUrl);
  try {
    const url = new URL(sourceUrl);
    if (/douyin\.com$/i.test(url.hostname) || /\.douyin\.com$/i.test(url.hostname)) {
      const ids = [
        url.searchParams.get('modal_id'),
        url.searchParams.get('vid'),
        url.pathname.match(/\/video\/(\d+)/)?.[1],
        url.pathname.match(/\/note\/(\d+)/)?.[1]
      ].filter(Boolean);
      ids.forEach(id => add(`https://www.douyin.com/video/${id}`));
    }
  } catch (_) {}
  return urls;
}

function findRecentPlatformDownload(outputDir) {
  const files = fs.readdirSync(outputDir)
    .filter(name => /^(\d+)_platform_/.test(name))
    .map(name => path.join(outputDir, name))
    .filter(filePath => fs.statSync(filePath).mtimeMs > Date.now() - 5 * 60 * 1000)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  const media = files.find(filePath => ['.mp4', '.mov', '.m4v', '.mp3', '.m4a', '.wav', '.webm'].includes(path.extname(filePath).toLowerCase()));
  if (!media) {
    return '';
  }
  return media;
}

async function downloadChromePageMediaUrl(sourceUrl, outputDir, platformErr) {
  const urls = await extractMediaUrlsFromChrome(sourceUrl);
  const sortedUrls = sortChromeMediaUrls(urls);
  for (const mediaUrl of sortedUrls) {
    const ext = isLikelyAudioMediaUrl(mediaUrl) ? '.m4a' : mediaUrl.includes('.mp3') ? '.mp3' : '.mp4';
    const filePath = path.join(outputDir, `${Date.now()}_chrome_douyin${ext}`);
    try {
      await downloadUrlWithHeaders(mediaUrl, filePath, {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
        Referer: 'https://www.douyin.com/'
      });
      return filePath;
    } catch (_) {}
  }
  if (platformErr) {
    throw new Error(`解析/下载抖音视频失败：已尝试 yt-dlp 和 Chrome 登录态兜底，但没有拿到可下载音频流。请保持自动打开的临时 Chrome 抖音视频页正在播放，再点一次提取。原始错误：${platformErr.message}`);
  }
  return '';
}

function isLikelyAudioMediaUrl(url) {
  return /media-audio|mp4a|mime_type=audio|\.m4a|\.mp3/i.test(String(url || ''));
}

function scoreChromeMediaUrl(url) {
  const value = String(url || '');
  if (isLikelyAudioMediaUrl(value)) return 100;
  if (/douyinvod|bytevod|mime_type=video|media-video|\.mp4/i.test(value)) return 40;
  return 0;
}

function sortChromeMediaUrls(urls) {
  return [...new Set(urls || [])]
    .filter(url => /^https?:/i.test(String(url || '')))
    .sort((a, b) => scoreChromeMediaUrl(b) - scoreChromeMediaUrl(a));
}

async function extractMediaUrlsFromChrome(sourceUrl) {
  const cdpUrls = await extractMediaUrlsViaChromeDebugging(sourceUrl);
  if (cdpUrls.length) return cdpUrls;
  const js = `(() => {
    const urls = [];
    const add = (u) => {
      if (u && /^https?:/.test(u) && !urls.includes(u)) urls.push(u);
    };
    document.querySelectorAll('video,source').forEach((el) => add(el.currentSrc || el.src));
    performance.getEntriesByType('resource').forEach((entry) => {
      const name = entry.name || '';
      if (/douyinvod|bytevod|v[0-9]+-web|mime_type=video|video_id=|\\.mp4|\\.m4a/i.test(name)) add(name);
    });
    return urls.join('\\n');
  })()`;
  const escapedJs = js.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  let matchHost = 'douyin.com';
  try { matchHost = new URL(sourceUrl).hostname.replace(/^www\./, ''); } catch (_) {}
  const script = `
    tell application "Google Chrome"
      repeat with w in windows
        repeat with t in tabs of w
          set tabUrl to URL of t
          if tabUrl contains "${matchHost}" then
            set resultText to execute t javascript "${escapedJs}"
            if resultText is not "" then return resultText
          end if
        end repeat
      end repeat
    end tell
    return ""
  `;
  const result = spawnSync('osascript', ['-e', script], {
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 1024 * 1024
  });
  const output = String(result.stdout || '').trim();
  if (output) {
    return output.split(/\r?\n/).map(item => item.trim()).filter(item => /^https?:/.test(item));
  }
  const err = String(result.stderr || result.error?.message || '').trim();
  if (/AppleScript.*JavaScript|Apple 事件中的 JavaScript|execute.*javascript/i.test(err)) {
    throw new Error('需要从已打开的 Chrome 抖音页面读取真实播放地址。请在 Chrome 菜单栏打开“查看 > 开发者 > 允许 Apple 事件中的 JavaScript”，然后保持该抖音视频页面正在播放，再回来提取文案。');
  }
  return [];
}

async function extractMediaUrlsViaChromeDebugging(sourceUrl) {
  try {
    await ensureChromeDebuggingSession(sourceUrl);
    const tabs = await fetchJsonWithTimeout('http://127.0.0.1:9222/json', 5000);
    const candidates = Array.isArray(tabs) ? tabs : [];
    const tab = findMatchingChromeDebugTab(candidates, sourceUrl)
      || candidates.find(item => item.webSocketDebuggerUrl && String(item.url || '').includes('douyin.com'))
      || candidates.find(item => item.webSocketDebuggerUrl);
    if (!tab?.webSocketDebuggerUrl) return [];
    await new Promise(resolve => setTimeout(resolve, 5000));
    return await evaluateChromeTabForMediaUrls(tab.webSocketDebuggerUrl);
  } catch (_) {
    return [];
  }
}

async function ensureChromeDebuggingSession(sourceUrl) {
  const targetUrl = getPreferredPlatformPageUrl(sourceUrl);
  try {
    await fetchJsonWithTimeout('http://127.0.0.1:9222/json/version', 1500);
    const tabs = await fetchJsonWithTimeout('http://127.0.0.1:9222/json', 1500);
    if (findMatchingChromeDebugTab(tabs, sourceUrl)) return;
    await openChromeDebugTab(targetUrl);
    const started = Date.now();
    while (Date.now() - started < 15000) {
      const nextTabs = await fetchJsonWithTimeout('http://127.0.0.1:9222/json', 1500);
      if (findMatchingChromeDebugTab(nextTabs, sourceUrl)) return;
      await new Promise(resolve => setTimeout(resolve, 700));
    }
    return;
  } catch (_) {}
  const home = process.env.HOME || app.getPath('home');
  const sourceRoot = path.join(home, 'Library/Application Support/Google/Chrome');
  const tempRoot = path.join('/tmp', 'fec-chrome-douyin-profile');
  spawnSync('rm', ['-rf', tempRoot], { timeout: 10000 });
  ensureDir(path.join(tempRoot, 'Default'));
  const localState = path.join(sourceRoot, 'Local State');
  const defaultProfile = path.join(sourceRoot, 'Default') + path.sep;
  if (fs.existsSync(localState)) spawnSync('rsync', ['-a', localState, tempRoot + path.sep], { timeout: 30000 });
  if (fs.existsSync(defaultProfile)) {
    spawnSync('rsync', [
      '-a',
      '--exclude=Cache',
      '--exclude=Code Cache',
      '--exclude=GPUCache',
      '--exclude=GrShaderCache',
      '--exclude=ShaderCache',
      '--exclude=Sessions',
      '--exclude=Session Storage',
      '--exclude=Service Worker/CacheStorage',
      '--exclude=Singleton*',
      defaultProfile,
      path.join(tempRoot, 'Default') + path.sep
    ], { timeout: 60000 });
  }
  spawnSync('open', [
    '-na', 'Google Chrome',
    '--args',
    `--user-data-dir=${tempRoot}`,
    '--remote-debugging-port=9222',
    '--no-first-run',
    targetUrl
  ], { timeout: 10000 });
  const started = Date.now();
  while (Date.now() - started < 20000) {
    try {
      await fetchJsonWithTimeout('http://127.0.0.1:9222/json/version', 1000);
      return;
    } catch (_) {
      await new Promise(resolve => setTimeout(resolve, 700));
    }
  }
  throw new Error('无法启动 Chrome 调试实例来解析抖音链接。');
}

function getPreferredPlatformPageUrl(sourceUrl) {
  return expandPlatformMediaUrls(sourceUrl).find(url => /douyin\.com\/video\/\d+/i.test(url)) || sourceUrl;
}

function getPlatformVideoIds(sourceUrl) {
  const ids = [];
  for (const candidate of expandPlatformMediaUrls(sourceUrl)) {
    try {
      const url = new URL(candidate);
      [
        url.searchParams.get('modal_id'),
        url.searchParams.get('vid'),
        url.pathname.match(/\/video\/(\d+)/)?.[1],
        url.pathname.match(/\/note\/(\d+)/)?.[1]
      ].filter(Boolean).forEach(id => {
        if (!ids.includes(id)) ids.push(id);
      });
    } catch (_) {}
  }
  return ids;
}

function findMatchingChromeDebugTab(tabs, sourceUrl) {
  const candidates = Array.isArray(tabs) ? tabs.filter(tab => tab?.webSocketDebuggerUrl) : [];
  return candidates.find(tab => isMatchingPlatformTab(tab?.url, sourceUrl));
}

function isMatchingPlatformTab(tabUrl, sourceUrl) {
  const tab = String(tabUrl || '');
  if (!tab.includes('douyin.com')) return false;
  const ids = getPlatformVideoIds(sourceUrl);
  return ids.length ? ids.some(id => tab.includes(id)) : expandPlatformMediaUrls(sourceUrl).some(candidate => tab === candidate);
}

async function openChromeDebugTab(targetUrl) {
  await fetchJsonWithTimeout(`http://127.0.0.1:9222/json/new?${encodeURIComponent(targetUrl)}`, 5000, { method: 'PUT' });
}

async function fetchJsonWithTimeout(url, timeoutMs, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function evaluateChromeTabForMediaUrls(webSocketUrl) {
  const nodeResult = evaluateChromeTabForMediaUrlsWithNode(webSocketUrl);
  if (nodeResult.length) return nodeResult;
  const expr = `(() => {
    const urls = [];
    const add = (u) => {
      if (u && /^https?:/.test(u) && !urls.includes(u)) urls.push(u);
    };
    document.querySelectorAll('video,source').forEach((el) => add(el.currentSrc || el.src));
    performance.getEntriesByType('resource').forEach((entry) => {
      const name = entry.name || '';
      if (/douyinvod|bytevod|v[0-9]+-web|mime_type=video|video_id=|\\.mp4|\\.m4a/i.test(name)) add(name);
    });
    return urls;
  })()`;
  if (typeof WebSocket === 'undefined') return [];
  return new Promise((resolve) => {
    const ws = new WebSocket(webSocketUrl);
    let id = 0;
    const send = (method, params = {}) => new Promise((resolveMessage, rejectMessage) => {
      const messageId = ++id;
      const timer = setTimeout(() => rejectMessage(new Error(`CDP timeout: ${method}`)), 5000);
      const onMessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id !== messageId) return;
        clearTimeout(timer);
        ws.removeEventListener('message', onMessage);
        resolveMessage(msg);
      };
      ws.addEventListener('message', onMessage);
      ws.send(JSON.stringify({ id: messageId, method, params }));
    });
    ws.addEventListener('open', async () => {
      try {
        await send('Runtime.enable');
        const msg = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        ws.close();
        const value = msg?.result?.result?.value;
        resolve(Array.isArray(value) ? value.filter(item => /^https?:/.test(item)) : []);
      } catch (_) {
        try { ws.close(); } catch (_) {}
        resolve([]);
      }
    }, { once: true });
    ws.addEventListener('error', () => resolve([]), { once: true });
    setTimeout(() => {
      try { ws.close(); } catch (_) {}
      resolve([]);
    }, 12000);
  });
}

function evaluateChromeTabForMediaUrlsWithNode(webSocketUrl) {
  const nodePath = findExecutable('node');
  if (!nodePath) return [];
  const script = `
    const webSocketUrl = ${JSON.stringify(webSocketUrl)};
    const expr = ${JSON.stringify(`(() => {
      const urls = [];
      const add = (u) => {
        if (u && /^https?:/.test(u) && !urls.includes(u)) urls.push(u);
      };
      document.querySelectorAll('video,source').forEach((el) => add(el.currentSrc || el.src));
      performance.getEntriesByType('resource').forEach((entry) => {
        const name = entry.name || '';
        if (/douyinvod|bytevod|v[0-9]+-web|mime_type=video|video_id=|\\.mp4|\\.m4a|media-audio/i.test(name)) add(name);
      });
      return urls;
    })()`)};
    (async () => {
      const ws = new WebSocket(webSocketUrl);
      let id = 0;
      function send(method, params = {}) {
        return new Promise((resolve, reject) => {
          const messageId = ++id;
          const timer = setTimeout(() => reject(new Error('timeout ' + method)), 8000);
          const onMessage = (event) => {
            const msg = JSON.parse(event.data);
            if (msg.id !== messageId) return;
            clearTimeout(timer);
            ws.removeEventListener('message', onMessage);
            resolve(msg);
          };
          ws.addEventListener('message', onMessage);
          ws.send(JSON.stringify({ id: messageId, method, params }));
        });
      }
      await new Promise((resolve, reject) => {
        ws.addEventListener('open', resolve, { once: true });
        ws.addEventListener('error', reject, { once: true });
        setTimeout(() => reject(new Error('open timeout')), 8000);
      });
      await send('Runtime.enable');
      await new Promise(resolve => setTimeout(resolve, 5000));
      const msg = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      ws.close();
      console.log(JSON.stringify(msg?.result?.result?.value || []));
    })().catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
  `;
  const result = spawnSync(nodePath, ['-e', script], {
    encoding: 'utf8',
    timeout: 20000,
    maxBuffer: 1024 * 1024
  });
  if (result.status !== 0) return [];
  try {
    const parsed = JSON.parse(String(result.stdout || '[]'));
    return Array.isArray(parsed) ? parsed.filter(item => /^https?:/.test(item)) : [];
  } catch (_) {
    return [];
  }
}

async function downloadUrlWithHeaders(url, filePath, headers = {}) {
  const resp = await fetch(url, { headers });
  if (!resp.ok) throw new Error(`下载媒体失败：HTTP ${resp.status}`);
  const buffer = Buffer.from(await resp.arrayBuffer());
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, buffer);
  return filePath;
}

async function downloadToFile(url, filePath) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`下载文件失败：HTTP ${resp.status}`);
  const buffer = Buffer.from(await resp.arrayBuffer());
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, buffer);
  return filePath;
}

function writeBase64File(value, filePath) {
  const clean = String(value || '').replace(/^data:[^;]+;base64,/, '');
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, Buffer.from(clean, 'base64'));
  return filePath;
}

function writeHexFile(value, filePath) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, Buffer.from(String(value || ''), 'hex'));
  return filePath;
}

async function synthesizeVoicePreview(candidateSettings = {}, options = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey,
    customVoices: Array.isArray(candidateSettings.customVoices) && candidateSettings.customVoices.length
      ? candidateSettings.customVoices
      : (existing.customVoices || []),
    voices: {
      ...existing.voices,
      ...(candidateSettings.voices || {})
    }
  };
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 MiniMax API 密钥。');
  const apiBaseUrl = normalizeMiniMaxBaseUrl(settings.apiBaseUrl);
  const model = (settings.model || 'speech-2.8-hd').trim();
  const role = String(options.role || 'voice').trim();
  const roleConfig = settings.voices?.[role] || {};
  const voiceId = String(options.voiceId || roleConfig.voiceId || 'English_CalmWoman').trim();
  const speed = Number(options.speed || roleConfig.speed || 1);
  const text = String(options.text || 'Hello, this is my voice preview. Welcome to Family English Studio.').trim();
  const customVoice = (settings.customVoices || []).find(item => typeof item === 'object' && item.voiceId === voiceId);
  if (customVoice?.engine === 'voxcpm') {
    const filePath = path.join(PREVIEW_DIR, `${Date.now()}_${safeName(role)}_${safeName(voiceId)}_preview.wav`);
    const result = await runVoxCpmSynthesis({
      text,
      outputPath: filePath,
      promptWavPath: customVoice.promptWavPath,
      promptText: customVoice.promptText,
      modelId: customVoice.modelId || 'openbmb/VoxCPM-0.5B',
      cfgValue: customVoice.cfgValue || 2.0,
      inferenceTimesteps: customVoice.inferenceTimesteps || 10,
      normalize: false,
      denoise: Boolean(customVoice.denoise)
    });
    return { filePath: result.filePath, model: 'VoxCPM', voiceId, hasAudio: true, localMode: true };
  }
  if (isXunlianRelayUrl(apiBaseUrl)) {
    const filePath = path.join(PREVIEW_DIR, `${Date.now()}_${safeName(role)}_${safeName(voiceId)}.mp3`);
    const { contentType, buffer } = await openAIBinaryRequest({
      baseUrl: apiBaseUrl,
      apiKey,
      pathName: '/audio/speech',
      featureName: '语音',
      body: {
        model: relayEndpointModel('speech', model),
        input: text,
        voice: voiceId,
        response_format: 'mp3',
        speed
      },
      timeoutMs: 120000
    });
    if (/json/.test(contentType)) {
      const raw = buffer.toString('utf8');
      let data = {};
      try { data = JSON.parse(raw); } catch (_) {}
      const media = pickMediaFromJson(data);
      if (!media) throw new Error(`语音接口没有返回音频 URL 或音频数据：${raw.slice(0, 180)}`);
      if (/^https?:\/\//.test(media)) await downloadToFile(media, filePath);
      else writeBase64File(media, filePath);
      return { filePath, model, voiceId, hasAudio: true, relayMode: true, sourceUrl: /^https?:\/\//.test(media) ? media : '' };
    }
    if (/text/.test(contentType)) {
      throw new Error(`语音接口没有返回音频文件（${contentType}）：${buffer.toString('utf8').slice(0, 180)}`);
    }
    ensureDir(path.dirname(filePath));
    fs.writeFileSync(filePath, buffer);
    return { filePath, model, voiceId, hasAudio: true, relayMode: true };
  }
  const data = await minimaxJsonRequest({
    baseUrl: apiBaseUrl,
    apiKey,
    pathName: '/t2a_v2',
    body: {
      model,
      text,
      stream: false,
      voice_setting: {
        voice_id: voiceId,
        speed,
        vol: 1,
        pitch: 0
      },
      audio_setting: {
        sample_rate: 32000,
        bitrate: 128000,
        format: 'mp3',
        channel: 1
      },
      output_format: 'hex',
      subtitle_enable: false
    },
    timeoutMs: 60000
  });
  const audio = data?.data?.audio || data?.audio || data?.data?.audio_hex;
  const b64 = data?.data?.audio_base64 || data?.audio_base64;
  const filePath = path.join(PREVIEW_DIR, `${Date.now()}_${safeName(role)}_${safeName(voiceId)}.mp3`);
  if (audio) writeHexFile(audio, filePath);
  else if (b64) writeBase64File(b64, filePath);
  else throw new Error('试听接口没有返回音频数据。');
  return { filePath, model, voiceId };
}

async function cloneVoice(candidateSettings = {}, options = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey,
    customVoices: existing.customVoices || []
  };
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 API 密钥。');
  const apiBaseUrl = normalizeMiniMaxBaseUrl(settings.apiBaseUrl);
  const filePath = String(options.filePath || '').trim();
  const sourceUrl = String(options.sourceUrl || '').trim();
  let referencePath = filePath && fs.existsSync(filePath) ? filePath : '';
  let downloadedFromUrl = false;
  if (!referencePath && sourceUrl) {
    referencePath = await downloadVoiceCloneReferenceUrl(sourceUrl);
    downloadedFromUrl = true;
  }
  if (!referencePath || !fs.existsSync(referencePath)) throw new Error('请选择参考音频/视频文件，或填写可下载的视频链接。');
  const voiceId = String(options.voiceId || '').trim();
  if (!/^[A-Za-z][A-Za-z0-9_-]{3,63}$/.test(voiceId)) {
    throw new Error('voice_id 需以字母开头，4-64 位，只能包含字母、数字、下划线和连字符。');
  }
  const previewText = String(options.previewText || 'Hello, this is my cloned voice for Family English Studio.').trim();
  const prepared = prepareVoiceCloneReference(referencePath);
  let fileId;
  try {
    fileId = await minimaxUploadFile({
      baseUrl: apiBaseUrl,
      apiKey,
      filePath: prepared.uploadPath,
      purpose: 'voice_clone'
    });
  } catch (err) {
    if (/没有开放音色复刻文件上传接口/.test(err.message)) {
      return {
        success: false,
        needsRelayVoiceClone: true,
        message: err.message,
        sourceType: downloadedFromUrl ? 'url' : prepared.sourceType,
        sourceUrl,
        downloadedPath: downloadedFromUrl ? referencePath : '',
        extractedAudioPath: prepared.uploadPath
      };
    }
    throw err;
  }
  const data = await minimaxJsonRequest({
    baseUrl: apiBaseUrl,
    apiKey,
    pathName: '/voice_clone',
    body: {
      file_id: fileId,
      voice_id: voiceId,
      text: previewText,
      model: settings.model || 'speech-2.8-hd'
    },
    timeoutMs: 180000
  });

  const demoAudio = data?.demo_audio || data?.data?.demo_audio || data?.data?.audio || '';
  let previewPath = '';
  if (demoAudio) {
    previewPath = path.join(PREVIEW_DIR, `${Date.now()}_${safeName(voiceId)}_clone_demo.mp3`);
    if (/^https?:\/\//i.test(demoAudio)) await downloadToFile(demoAudio, previewPath);
    else writeHexFile(demoAudio, previewPath);
  }

  const customVoices = [
    ...new Map([
      ...(settings.customVoices || []).map((item) => [item.voiceId || item, item]),
      [voiceId, { voiceId, label: `${voiceId} · cloned voice`, createdAt: new Date().toISOString() }]
    ]).values()
  ];
  const next = { ...existing, customVoices };
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2), 'utf8');
  return {
    success: true,
    voiceId,
    fileId,
    previewPath,
    sourceType: downloadedFromUrl ? 'url' : prepared.sourceType,
    sourceUrl,
    downloadedPath: downloadedFromUrl ? referencePath : '',
    extractedAudioPath: prepared.sourceType === 'video' ? prepared.uploadPath : ''
  };
}

async function generateVoxCpmVoice(candidateSettings = {}, options = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    voxcpm: { ...defaultSettings().voxcpm, ...(existing.voxcpm || {}), ...(candidateSettings.voxcpm || {}) }
  };
  const filePath = String(options.filePath || '').trim();
  if (!filePath || !fs.existsSync(filePath)) throw new Error('请选择用于 VoxCPM2 复刻的参考音频或视频文件。');
  const text = String(options.text || 'Hello, this is my cloned voice for Family English Studio.').trim();
  if (!text) throw new Error('请输入试音文案。');
  const prepared = prepareVoiceCloneReference(filePath);
  ensureDir(VOXCPM_DIR);
  ensureDir(PREVIEW_DIR);
  const requestedVoiceId = safeName(options.voiceId || options.name || path.basename(filePath, path.extname(filePath)), 'voxcpm_voice');
  const voiceId = requestedVoiceId.startsWith('voxcpm_') ? requestedVoiceId : `voxcpm_${requestedVoiceId}`;
  if (!/^voxcpm_[A-Za-z0-9_.-]{2,58}$/.test(voiceId)) {
    throw new Error('音色名称只能包含字母、数字、下划线、中横线或点，建议例如 voxcpm_dad_warm。');
  }
  const outputPath = path.join(VOXCPM_DIR, `${Date.now()}_${safeName(voiceId)}_voxcpm2.wav`);
  const voxcpm = settings.voxcpm || {};
  const promptText = String(options.promptText || '').trim();
  return runVoxCpmSynthesis({
    text,
    outputPath,
    promptWavPath: prepared.uploadPath,
    promptText,
    modelId: String(voxcpm.modelId || 'openbmb/VoxCPM-0.5B'),
    device: String(voxcpm.device || 'auto'),
    cfgValue: Number(voxcpm.cfgValue) || 2.0,
    inferenceTimesteps: Number(voxcpm.inferenceTimesteps) || 10,
    cacheDir: voxcpm.cacheDir || '',
    normalize: voxcpm.normalize === true,
    denoise: Boolean(voxcpm.denoise),
    noOptimize: Boolean(voxcpm.noOptimize),
    localFilesOnly: Boolean(voxcpm.localFilesOnly)
  }).then((result) => {
    result.sourceType = prepared.sourceType;
    result.referencePath = filePath;
    result.extractedAudioPath = prepared.sourceType === 'video' ? prepared.uploadPath : '';
    result.text = text;
    result.promptText = promptText;
    const customVoice = {
      voiceId,
      label: `${voiceId} · VoxCPM 本地复刻`,
      engine: 'voxcpm',
      promptWavPath: result.extractedAudioPath || result.referencePath,
      promptText,
      modelId: String(voxcpm.modelId || 'openbmb/VoxCPM-0.5B'),
      cfgValue: Number(voxcpm.cfgValue) || 2.0,
      inferenceTimesteps: Number(voxcpm.inferenceTimesteps) || 10,
      normalize: false,
      denoise: Boolean(voxcpm.denoise),
      createdAt: new Date().toISOString()
    };
    const customVoices = [
      ...new Map([
        ...(existing.customVoices || []).map((item) => [item.voiceId || item, item]),
        [voiceId, customVoice]
      ]).values()
    ];
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify({ ...existing, customVoices }, null, 2), 'utf8');
    return { ...result, voiceId, customVoice };
  });
}

function runVoxCpmSynthesis({
  text,
  outputPath,
  promptWavPath,
  promptText,
  modelId = 'openbmb/VoxCPM-0.5B',
  device = 'auto',
  cfgValue = 2.0,
  inferenceTimesteps = 10,
  cacheDir = '',
  normalize = false,
  denoise = false,
  noOptimize = false,
  localFilesOnly = false
}) {
  const args = [
    VOXCPM_SCRIPT,
    '--reference-audio', promptWavPath,
    '--output', outputPath,
    '--text', text,
    '--model-id', modelId,
    '--device', device,
    '--cfg-value', String(cfgValue),
    '--inference-timesteps', String(inferenceTimesteps)
  ];
  if (promptText) args.push('--prompt-text', promptText);
  if (cacheDir) args.push('--cache-dir', String(cacheDir));
  if (normalize) args.push('--normalize');
  if (denoise) args.push('--denoise');
  if (noOptimize) args.push('--no-optimize');
  if (localFilesOnly) args.push('--local-files-only');

  return new Promise((resolve, reject) => {
    const proc = spawn(getPythonCmd(), args, {
      env: {
        ...process.env,
        HF_HUB_DISABLE_XET: '1',
        HF_HUB_ENABLE_HF_TRANSFER: '0'
      }
    });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', data => { stdout += data.toString(); });
    proc.stderr.on('data', data => { stderr += data.toString(); });
    proc.on('close', code => {
      const marker = stdout.split(/\r?\n/).reverse().find(line => line.startsWith('VOXCPM_RESULT_JSON='));
      let payload = null;
      if (marker) {
        try { payload = JSON.parse(marker.replace('VOXCPM_RESULT_JSON=', '')); } catch (_) {}
      }
      if (code !== 0 || payload?.success === false) {
        const message = payload?.error || stderr || stdout || `VoxCPM2 生成失败：Exit ${code}`;
        return reject(new Error(message.trim()));
      }
      resolve(payload);
    });
    proc.on('error', reject);
  });
}

async function testModelConnection(candidateSettings = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey,
    voices: { ...existing.voices, ...(candidateSettings.voices || {}) }
  };
  const mom = settings.voices?.mom || {};
  return synthesizeVoicePreview(settings, {
    role: 'mom',
    voiceId: mom.voiceId || 'English_CalmWoman',
    speed: mom.speed || 1,
    text: 'Hi.'
  });
}

function stripModelScript(text, allowedRoles = ['Mom', 'Dyson', 'Dane']) {
  const roles = (Array.isArray(allowedRoles) && allowedRoles.length ? allowedRoles : ['Mom', 'Dyson', 'Dane'])
    .map(role => String(role || '').trim())
    .filter(Boolean);
  const rolePattern = new RegExp(`^(${roles.map(escapeRegExp).join('|')}):\\s+\\S`, 'i');
  return String(text || '')
    .replace(/^```(?:text|txt|markdown)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .split('\n')
    .map(line => line.trim())
    .filter(line => rolePattern.test(line))
    .join('\n');
}

function stripMarkdownFence(text) {
  return String(text || '')
    .replace(/^```(?:text|txt|markdown|md)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

function runTranscribeScript({ filePath, language = 'auto' }) {
  if (!fs.existsSync(TRANSCRIBE_SCRIPT)) throw new Error('缺少转写脚本 transcribe_media.py。');
  if (!fs.existsSync(filePath)) throw new Error('请选择存在的音频或视频文件。');
  ensureUserDirs();
  return new Promise((resolve, reject) => {
    const pythonCmd = getPythonCmd();
    const status = getSystemStatus();
    const toolDirs = [status.ffmpeg, status.ffprobe].filter(Boolean).map(toolPath => path.dirname(toolPath));
    const env = {
      ...process.env,
      PATH: [...new Set([...toolDirs, process.env.PATH || ''])].join(path.delimiter),
      FEC_COPY_DIR: COPY_DIR,
      FEC_WHISPER_MODEL: process.env.FEC_WHISPER_MODEL || 'Systran/faster-whisper-tiny'
    };
    const args = [
      TRANSCRIBE_SCRIPT,
      filePath,
      '--output-dir', COPY_DIR,
      '--language', language || 'auto'
    ];
    const proc = spawn(pythonCmd, args, { env });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', data => { stdout += data.toString(); });
    proc.stderr.on('data', data => { stderr += data.toString(); });
    proc.on('error', reject);
    proc.on('close', code => {
      if (code !== 0) {
        reject(new Error(stderr || `转写进程退出：${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout.trim().split('\n').pop() || '{}'));
      } catch (_) {
        reject(new Error(`转写结果不是 JSON：${stdout.slice(0, 200)} ${stderr.slice(0, 200)}`));
      }
    });
  });
}

async function polishCopywriting({ transcript, style, settings }) {
  const mode = String(style || 'transcript');
  if (mode === 'transcript') return transcript;
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) return transcript;
  const baseUrl = normalizeMiniMaxBaseUrl(settings.textApiBaseUrl || settings.apiBaseUrl);
  const model = settings.textModel || 'MiniMax-M2.7';
  const stylePrompt = {
    clean: '整理为通顺自然的文案，保留原意，去掉口癖和重复，按段落输出。',
    short_video: '整理为适合短视频口播/字幕的中文文案，开头有抓人的一句话，段落短，节奏清楚。',
    english_learning: '整理为亲子英语频道可用的文案，保留英文表达，必要时补充简短中文说明。'
  }[mode] || '整理为通顺自然的文案。';

  const messages = [
    { role: 'system', content: 'You are a careful copy editor. Return only the final copy, no explanations.' },
    { role: 'user', content: `${stylePrompt}\n\n原始转写：\n${transcript.slice(0, 12000)}` }
  ];

  if (isXunlianRelayUrl(baseUrl)) {
    const result = await openAIChatCompletion({ baseUrl, apiKey, model, messages, maxTokens: 1800, temperature: 0.4, timeoutMs: 120000 });
    return stripMarkdownFence(result.content);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);
  try {
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0.4, max_completion_tokens: 1800 })
    });
    const raw = await resp.text();
    let data = {};
    try { data = JSON.parse(raw); } catch (_) { throw new Error(`文案整理接口返回的不是 JSON（HTTP ${resp.status}）：${raw.slice(0, 160)}`); }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${data?.error?.message || data?.base_resp?.status_msg || raw.slice(0, 200)}`);
    return stripMarkdownFence(data?.choices?.[0]?.message?.content || data?.reply || data?.output_text || transcript);
  } finally {
    clearTimeout(timeout);
  }
}

async function extractCopywriting(options = {}) {
  const settings = readSettings();
  const filePath = String(options.filePath || '').trim();
  const sourceUrl = String(options.sourceUrl || '').trim();
  const language = String(options.language || 'auto');
  const style = String(options.style || 'transcript');
  let sourcePath = filePath && fs.existsSync(filePath) ? filePath : '';
  let downloadedFromUrl = false;
  if (!sourcePath && sourceUrl) {
    sourcePath = await downloadCopywritingMediaUrl(sourceUrl);
    downloadedFromUrl = true;
  }
  if (!sourcePath || !fs.existsSync(sourcePath)) {
    throw new Error('请选择音频/视频文件，或填写可下载的视频链接。');
  }
  const result = await runTranscribeScript({ filePath: sourcePath, language });
  const transcript = String(result.transcript || '').trim();
  if (!transcript) throw new Error('没有识别到可用文本，请换一段人声更清晰的音视频。');
  const copy = await polishCopywriting({ transcript, style, settings });
  const sourceStem = safeName(path.basename(sourcePath, path.extname(sourcePath)), 'copywriting');
  const copyPath = path.join(COPY_DIR, `${sourceStem}_${style}_copy.txt`);
  fs.writeFileSync(copyPath, copy + '\n', 'utf8');
  return {
    ...result,
    copy,
    copyPath,
    transcriptPath: result.txtPath,
    sourcePath,
    sourceUrl,
    downloadedFromUrl,
    style
  };
}

async function generateSituationScript(options = {}) {
  const settings = readSettings();
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先在设置页填写 MiniMax 官方 API Key。');

  let apiBaseUrl;
  try {
    apiBaseUrl = normalizeMiniMaxBaseUrl(settings.textApiBaseUrl || settings.apiBaseUrl);
  } catch (_) {
    throw new Error('文本 API Base URL 格式不正确，请填写类似 https://api.minimaxi.com/v1');
  }

  const topic = String(options.topic || '').trim() || 'a warm family conversation at home';
  const episode = String(options.episode || '').trim() || '001';
  const lineCount = Math.max(8, Math.min(40, Number(options.lineCount) || 18));
  const level = String(options.level || 'preschool / very simple').trim();
  const model = (settings.textModel || 'MiniMax-M2.7').trim();
  const language = String(options.language || 'English').trim() || 'English';
  const mode = String(options.mode || 'dialogue').trim() === 'monologue' ? 'monologue' : 'dialogue';
  const roleProfiles = options.roleProfiles && typeof options.roleProfiles === 'object' ? options.roleProfiles : {};
  const allRoles = [...new Set(['Mom', 'Dyson', 'Dane', ...Object.keys(roleProfiles)])];
  const speakers = (Array.isArray(options.speakers) ? options.speakers : [])
    .map(role => String(role || '').trim())
    .filter(role => allRoles.includes(role));
  const primarySpeaker = allRoles.includes(options.primarySpeaker) ? options.primarySpeaker : (speakers[0] || 'Mom');
  const activeSpeakers = mode === 'monologue'
    ? [primarySpeaker]
    : (speakers.length ? speakers : allRoles).slice(0, Math.max(1, Math.min(3, Number(options.speakerCount) || 3)));
  const characterNotes = {
    Mom: 'Mom is warm, clear, patient, and parent-like.',
    Dyson: 'Dyson is a curious, confident 10-year-old boy.',
    Dane: 'Dane is a cute 3-year-old toddler with short simple lines.',
    ...Object.fromEntries(Object.entries(roleProfiles).map(([role, profile]) => [role, `${role} is ${String(profile || '').trim()}.`]))
  };

  const prompt = [
    `Create episode ${episode} of "Family English Studio".`,
    `Situation/topic: ${topic}.`,
    `Output language: ${language}.`,
    `Audience and content difficulty: ${level}.`,
    `Format: ${mode === 'monologue' ? 'single-speaker narration / oral presentation' : `${activeSpeakers.length}-person dialogue`}.`,
    `Write exactly ${lineCount} ${mode === 'monologue' ? 'spoken lines' : 'dialogue lines'}.`,
    `Allowed speaker labels: ${activeSpeakers.join(', ')}.`,
    mode === 'monologue'
      ? `Only ${primarySpeaker} may speak. Every line must start with exactly "${primarySpeaker}:".`
      : `Every line must start with exactly one of: ${activeSpeakers.map(role => `"${role}:"`).join(', ')}.`,
    activeSpeakers.map(role => characterNotes[role] || `${role} should speak naturally for this role.`).join(' '),
    language.toLowerCase().includes('bilingual')
      ? 'Use natural Chinese-English bilingual phrasing, but keep each line concise and TTS-friendly.'
      : 'Use natural spoken language and short TTS-friendly sentences.',
    'Do not include title, notes, markdown, translations unless bilingual was requested, scene directions, numbering, or extra commentary.'
  ].join('\n');

  try {
    let resp;
    let raw = '';
    let data = {};
    const body = JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content: 'You write clean dialogue scripts for family English audio lessons. Return only valid dialogue lines.'
        },
        { role: 'user', content: prompt }
      ],
      temperature: 0.7,
      max_completion_tokens: 1800
    });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 180000);
      try {
        resp = await fetch(`${apiBaseUrl}/chat/completions`, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body
        });
        raw = await resp.text();
      } catch (err) {
        const cause = err.cause;
        const detail = cause?.code
          ? `${cause.code}: ${cause.message}`
          : err.message;
        if (err?.name === 'AbortError') {
          if (attempt < 2) {
            await wait([5000, 12000][attempt]);
            continue;
          }
          throw new Error(`连接 ${apiBaseUrl} 超时。已等待 3 分钟并自动重试 3 次，仍没有返回；请稍后再试，或检查中转站文本模型是否拥堵。`);
        }
        const retryableNetworkError = /UND_ERR_SOCKET|ECONNRESET|ETIMEDOUT|EPIPE|socket|other side closed/i.test(String(detail));
        if (retryableNetworkError && attempt < 2) {
          await wait([5000, 12000][attempt]);
          continue;
        }
        if (retryableNetworkError) {
          throw new Error(`连接 ${apiBaseUrl} 被上游断开。已自动重试 3 次仍失败；这通常是中转站或上游模型连接不稳定，请稍后再试。详情：${detail}`);
        }
        throw new Error(`无法连接到 ${apiBaseUrl}。${detail}`);
      } finally {
        clearTimeout(timeout);
      }

      try {
        data = JSON.parse(raw);
      } catch (_) {
        throw new Error(`剧本接口返回的不是 JSON（HTTP ${resp.status}）：${raw.slice(0, 160)}`);
      }

      const msg = data?.base_resp?.status_msg || data?.error?.message || raw.slice(0, 200);
      const isConcurrencyLimit = resp.status === 429 && /concurrency|并发|limit/i.test(String(msg));
      if (!isConcurrencyLimit || attempt === 2) break;
      await wait([5000, 12000][attempt]);
    }

    if (!resp.ok) {
      const msg = data?.base_resp?.status_msg || data?.error?.message || raw.slice(0, 200);
      if (resp.status === 429 && /concurrency|并发|limit/i.test(String(msg))) {
        throw new Error('账号当前并发已满，已自动重试 3 次仍未释放。请稍等 30 秒后再点一次，或检查中转站该分组是否有其他任务正在跑。');
      }
      throw new Error(`HTTP ${resp.status}: ${msg}`);
    }

    const statusCode = data?.base_resp?.status_code;
    if (typeof statusCode === 'number' && statusCode !== 0) {
      throw new Error(data?.base_resp?.status_msg || `接口状态码 ${statusCode}`);
    }

    const content = data?.choices?.[0]?.message?.content || data?.reply || data?.output_text || '';
    const script = stripModelScript(content, activeSpeakers);
    if (!script) {
      throw new Error('模型没有返回可用剧本，请换一个主题重试。');
    }

    return { script, model };
  } catch (err) {
    throw err;
  }
}

async function testTextModelConnection(candidateSettings = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey
  };
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 MiniMax API 密钥。');

  let apiBaseUrl;
  try {
    apiBaseUrl = normalizeMiniMaxBaseUrl(settings.textApiBaseUrl || settings.apiBaseUrl);
  } catch (_) {
    throw new Error('文本 API Base URL 格式不正确，请填写类似 https://api.minimaxi.com/v1');
  }

  const model = (settings.textModel || 'MiniMax-M2.7').trim();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    let resp;
    try {
      resp = await fetch(`${apiBaseUrl}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Reply with OK.' }],
          temperature: 0,
          max_completion_tokens: 16
        })
      });
    } catch (err) {
      const cause = err.cause;
      const detail = cause?.code
        ? `${cause.code}: ${cause.message}`
        : err.message;
      throw new Error(`无法连接到 ${apiBaseUrl}。${detail}`);
    }

    const raw = await resp.text();
    let data = {};
    try {
      data = JSON.parse(raw);
    } catch (_) {
      const hint = /^\s*<!doctype html/i.test(raw) || /^\s*<html/i.test(raw)
        ? '接口返回了网页 HTML，通常是文本 Base URL 不对；MiniMax 兼容接口一般应以 /v1 结尾。'
        : '接口返回的内容不是 JSON。';
      throw new Error(`${hint}（HTTP ${resp.status}，请求地址：${apiBaseUrl}/chat/completions）：${raw.slice(0, 160)}`);
    }

    if (!resp.ok) {
      const msg = data?.base_resp?.status_msg || data?.error?.message || raw.slice(0, 200);
      throw new Error(`HTTP ${resp.status}: ${msg}`);
    }

    const statusCode = data?.base_resp?.status_code;
    if (typeof statusCode === 'number' && statusCode !== 0) {
      throw new Error(data?.base_resp?.status_msg || `接口状态码 ${statusCode}`);
    }

    const content = data?.choices?.[0]?.message?.content || data?.reply || data?.output_text || '';
    return { success: true, baseUrl: apiBaseUrl, model, reply: String(content).slice(0, 40) };
  } finally {
    clearTimeout(timeout);
  }
}

async function generateLyrics(options = {}) {
  const saved = readSettings();
  const settings = options.settings
    ? { ...saved, ...options.settings, apiKey: options.settings.apiKey || saved.apiKey }
    : saved;
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先在设置页填写 MiniMax API 密钥。');
  const apiBaseUrl = normalizeMiniMaxBaseUrl(settings.musicApiBaseUrl || settings.textApiBaseUrl || settings.apiBaseUrl);
  const topic = String(options.topic || '').trim() || 'a warm family English song';
  const style = String(options.style || '').trim() || 'bright children song, simple English, warm family feeling';
  const data = await minimaxJsonRequest({
    baseUrl: apiBaseUrl,
    apiKey,
    pathName: '/lyrics/generations',
    body: {
      model: 'write_full_song',
      mode: 'write_full_song',
      prompt: `${topic}\nStyle: ${style}\nWrite simple English lyrics for kids. Include a catchy chorus.`
    }
  });
  const lyrics = data?.lyrics || data?.data?.lyrics || data?.data?.text || data?.choices?.[0]?.message?.content || '';
  if (!lyrics) throw new Error('歌词接口没有返回可用歌词。');
  return { lyrics: String(lyrics).trim(), model: 'lyrics_generation' };
}

async function generateMusic(options = {}) {
  const saved = readSettings();
  const settings = options.settings
    ? { ...saved, ...options.settings, apiKey: options.settings.apiKey || saved.apiKey }
    : saved;
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先在设置页填写 MiniMax API 密钥。');
  const apiBaseUrl = normalizeMiniMaxBaseUrl(settings.musicApiBaseUrl || settings.apiBaseUrl);
  const model = (settings.musicModel || 'music-2.6').trim();
  const title = safeName(options.title || options.kind || 'music');
  const prompt = String(options.prompt || '').trim() || 'warm, bright, playful family English background music';
  const lyrics = String(options.lyrics || '').trim();
  const instrumental = Boolean(options.instrumental);
  const effectiveLyrics = instrumental
    ? ''
    : lyrics || '[Verse]\nHello colors, hello day\nWe learn English as we play\n[Chorus]\nSing along, bright and clear\nFamily English brings us near';
  if (isXunlianRelayUrl(apiBaseUrl)) {
    const relayLyrics = instrumental ? '[Instrumental]\nNo vocals. No lyrics.' : effectiveLyrics;
    const relayPrompt = instrumental ? `${prompt}\nNo vocals. No lyrics. Instrumental background music only.` : prompt;
    const data = await openAIJsonRequest({
      baseUrl: apiBaseUrl,
      apiKey,
      pathName: '/music/generations',
      featureName: '音乐',
      body: {
        model: relayEndpointModel('music', model),
        prompt: relayPrompt,
        lyrics: relayLyrics,
        is_instrumental: false,
        output_format: 'mp3'
      },
      timeoutMs: 300000
    });
    const media = pickMediaFromJson(data);
    if (!media) throw new Error('音乐接口没有返回音频 URL 或音频数据。');
    const filePath = path.join(MUSIC_DIR, `${Date.now()}_${title}.mp3`);
    if (/^https?:\/\//.test(media)) await downloadToFile(media, filePath);
    else writeBase64File(media, filePath);
    return { filePath, model, sourceUrl: /^https?:\/\//.test(media) ? media : '', compatibilityMode: instrumental ? 'xunlian-instrumental-via-lyrics' : '' };
  }
  const data = await minimaxJsonRequest({
    baseUrl: apiBaseUrl,
    apiKey,
    pathName: '/music_generation',
    body: {
      model,
      prompt,
      lyrics: effectiveLyrics,
      is_instrumental: instrumental,
      output_format: 'hex',
      audio_setting: {
        sample_rate: 44100,
        bitrate: 256000,
        format: 'mp3'
      }
    },
    timeoutMs: 300000
  });
  const url = data?.data?.audio_url || data?.audio_url || data?.music_url || data?.data?.music_url;
  const audio = data?.data?.audio || data?.audio || data?.data?.audio_hex;
  const b64 = data?.data?.audio_base64 || data?.audio_base64;
  const filePath = path.join(MUSIC_DIR, `${Date.now()}_${title}.mp3`);
  if (url) await downloadToFile(url, filePath);
  else if (audio) writeHexFile(audio, filePath);
  else if (b64) writeBase64File(b64, filePath);
  else throw new Error('音乐接口没有返回音频 URL 或音频数据。');
  return { filePath, model, sourceUrl: url || '' };
}

async function generateImageAsset(options = {}) {
  const saved = readSettings();
  const settings = options.settings
    ? { ...saved, ...options.settings, apiKey: options.settings.apiKey || saved.apiKey }
    : saved;
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先在设置页填写 MiniMax API 密钥。');
  const apiBaseUrl = normalizeMiniMaxBaseUrl(settings.imageApiBaseUrl || settings.apiBaseUrl);
  const model = (settings.imageModel || 'image-01').trim();
  const type = safeName(options.type || 'image');
  const prompt = String(options.prompt || '').trim();
  if (!prompt) throw new Error('请填写图片提示词。');
  if (prompt.length > 1500) {
    throw new Error(`图片提示词过长：${prompt.length}/1500。请删减细节后再生成。`);
  }
  const aspectRatio = String(options.aspectRatio || '16:9');
  if (isXunlianRelayUrl(apiBaseUrl)) {
    const sizeByRatio = {
      '1:1': '1024x1024',
      '16:9': '1536x864',
      '9:16': '864x1536',
      '4:3': '1024x768',
      '3:4': '768x1024'
    };
    const data = await openAIJsonRequest({
      baseUrl: apiBaseUrl,
      apiKey,
      pathName: '/images/generations',
      featureName: '图片',
      body: {
        model: relayEndpointModel('image', model),
        prompt,
        n: 1,
        size: sizeByRatio[aspectRatio] || '1024x1024'
      },
      timeoutMs: 180000
    });
    const media = pickMediaFromJson(data);
    if (!media) throw new Error('图片接口没有返回图片 URL 或图片数据。');
    const filePath = path.join(IMAGE_DIR, `${Date.now()}_${type}.png`);
    if (/^https?:\/\//.test(media)) await downloadToFile(media, filePath);
    else writeBase64File(media, filePath);
    return { filePath, model, sourceUrl: /^https?:\/\//.test(media) ? media : '' };
  }
  const data = await minimaxJsonRequest({
    baseUrl: apiBaseUrl,
    apiKey,
    pathName: '/image_generation',
    body: {
      model,
      prompt,
      aspect_ratio: aspectRatio,
      response_format: 'url'
    },
    timeoutMs: 180000
  });
  const images = data?.data?.image_urls || data?.data?.images || data?.image_urls || data?.images || [];
  const first = Array.isArray(images) ? images[0] : images;
  const url = typeof first === 'string' ? first : first?.url || first?.image_url;
  const b64 = data?.data?.image_base64 || data?.image_base64 || first?.b64_json || first?.base64;
  const filePath = path.join(IMAGE_DIR, `${Date.now()}_${type}.png`);
  if (url) await downloadToFile(url, filePath);
  else if (b64) writeBase64File(b64, filePath);
  else throw new Error('图片接口没有返回图片 URL 或图片数据。');
  return { filePath, model, sourceUrl: url || '' };
}

function imageFileToDataUrl(filePath) {
  if (/^https?:\/\//i.test(String(filePath || ''))) return String(filePath);
  if (String(filePath || '').startsWith('data:image/')) return String(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mimeMap = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp'
  };
  const mime = mimeMap[ext];
  if (!mime) throw new Error('参考图片只支持 png、jpg、jpeg 或 webp。');
  const stat = fs.statSync(filePath);
  if (stat.size > 20 * 1024 * 1024) throw new Error('参考图片不能超过 20MB。');
  return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

function sampleVideoFirstFrameDataUrl() {
  return 'https://filecdn.minimax.chat/public/85c96368-6ead-4eae-af9c-116be878eac3.png';
}

function getTaskStatus(data) {
  return data?.status || data?.data?.status || data?.task_status || data?.data?.task_status || '';
}

function getVideoFileId(data) {
  return data?.file_id || data?.data?.file_id || data?.video?.file_id || data?.data?.video?.file_id || '';
}

async function retrieveVideoDownloadUrl({ baseUrl, apiKey, fileId }) {
  const data = await minimaxGetRequest({
    baseUrl,
    apiKey,
    pathName: '/files/retrieve',
    query: { file_id: fileId },
    timeoutMs: 60000
  });
  const url = data?.file?.download_url || data?.data?.file?.download_url || data?.download_url || data?.data?.download_url;
  if (!url) throw new Error('视频文件已生成，但 files/retrieve 没有返回 download_url。');
  return url;
}

async function generateVideoAsset(options = {}) {
  const saved = readSettings();
  const settings = options.settings
    ? { ...saved, ...options.settings, apiKey: options.settings.apiKey || saved.apiKey }
    : saved;
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先在设置页填写 MiniMax API 密钥。');
  const apiBaseUrl = normalizeMiniMaxBaseUrl(settings.videoApiBaseUrl || settings.apiBaseUrl);
  const model = (settings.videoModel || 'MiniMax-Hailuo-2.3').trim();
  const mode = String(options.mode || 'text').trim();
  const isFastVideoModel = /MiniMax-Hailuo-2\.3-Fast/i.test(model);
  const title = safeName(options.title || mode || 'video');
  const prompt = String(options.prompt || '').trim();
  if (!prompt) throw new Error('请填写视频提示词。');
  if (prompt.length > 2000) throw new Error(`视频提示词过长：${prompt.length}/2000。请删减后再生成。`);

  const body = { model, prompt, prompt_optimizer: true };
  const duration = Number(options.duration);
  if (duration) body.duration = Math.max(6, Math.min(10, duration));
  const resolution = String(options.resolution || '').trim();
  if (resolution) body.resolution = resolution;
  if (body.duration === 10 && body.resolution === '1080P') body.resolution = '768P';
  if (/^(T2V-01|T2V-01-Director|I2V-01|I2V-01-Director|I2V-01-live)$/i.test(model)) {
    body.duration = 6;
    body.resolution = '720P';
  }

  if (mode === 'image' || isFastVideoModel) {
    const imagePath = String(options.imagePath || '').trim() || (isFastVideoModel ? sampleVideoFirstFrameDataUrl() : '');
    if (!imagePath) throw new Error('图生视频模式需要先选择参考图片。');
    body.first_frame_image = imageFileToDataUrl(imagePath);
  }

  if (isXunlianRelayUrl(apiBaseUrl)) {
    const data = await openAIJsonRequest({
      baseUrl: apiBaseUrl,
      apiKey,
      pathName: '/videos/generations',
      featureName: '视频',
      body: {
        model: relayEndpointModel('video', model),
        prompt,
        duration: body.duration || 5,
        resolution: body.resolution || '768P',
        aspect_ratio: String(options.aspectRatio || '16:9'),
        prompt_optimizer: true,
        ...(body.first_frame_image ? { first_frame_image: body.first_frame_image } : {})
      },
      timeoutMs: 300000
    });
    const media = pickMediaFromJson(data);
    if (!media) throw new Error('视频接口没有返回视频 URL 或视频数据。');
    const filePath = path.join(VIDEO_DIR, `${Date.now()}_${title}.mp4`);
    if (/^https?:\/\//.test(media)) await downloadToFile(media, filePath);
    else writeBase64File(media, filePath);
    return { filePath, model, sourceUrl: /^https?:\/\//.test(media) ? media : '' };
  }

  const createData = await minimaxJsonRequest({
    baseUrl: apiBaseUrl,
    apiKey,
    pathName: '/video_generation',
    body,
    timeoutMs: 120000
  });
  const taskId = createData?.task_id || createData?.data?.task_id || createData?.id || createData?.data?.id;
  if (!taskId) throw new Error('视频任务创建成功但没有返回 task_id。');

  const started = Date.now();
  const maxWaitMs = Number(options.maxWaitMs) || 15 * 60 * 1000;
  let lastData = createData;
  while (Date.now() - started < maxWaitMs) {
    await new Promise(resolve => setTimeout(resolve, 8000));
    lastData = await minimaxGetRequest({
      baseUrl: apiBaseUrl,
      apiKey,
      pathName: '/query/video_generation',
      query: { task_id: taskId },
      timeoutMs: 60000
    });
    const status = String(getTaskStatus(lastData)).toLowerCase();
    if (['success', 'succeeded', 'completed', 'complete'].includes(status)) break;
    if (['failed', 'fail', 'error', 'rejected'].includes(status)) {
      const msg = lastData?.base_resp?.status_msg || lastData?.error?.message || lastData?.data?.error_msg || '视频生成任务失败。';
      throw new Error(msg);
    }
  }

  const fileId = getVideoFileId(lastData);
  if (!fileId) throw new Error(`视频任务仍未完成或没有返回 file_id，请稍后重试查询。task_id=${taskId}`);
  const downloadUrl = await retrieveVideoDownloadUrl({ baseUrl: apiBaseUrl, apiKey, fileId });
  const filePath = path.join(VIDEO_DIR, `${Date.now()}_${title}.mp4`);
  await downloadToFile(downloadUrl, filePath);
  return { filePath, model, taskId, fileId, sourceUrl: downloadUrl };
}

async function testLyricsConnection(candidateSettings = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey
  };
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 MiniMax API 密钥。');
  const apiBaseUrl = normalizeMiniMaxBaseUrl(settings.musicApiBaseUrl || settings.apiBaseUrl);
  const data = await minimaxJsonRequest({
    baseUrl: apiBaseUrl,
    apiKey,
    pathName: '/lyrics/generations',
    body: {
      model: 'write_full_song',
      mode: 'write_full_song',
      prompt: 'Write one short English kids song line about colors.'
    },
    timeoutMs: 60000
  });
  const text = data?.lyrics || data?.data?.lyrics || data?.data?.text || data?.choices?.[0]?.message?.content || '';
  if (!text) throw new Error('歌词接口返回成功，但没有可用歌词内容。');
  return { success: true, baseUrl: apiBaseUrl, model: 'lyrics_generation' };
}

async function testMusicConnection(candidateSettings = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey
  };
  return generateMusic({
    title: 'model_test_music',
    prompt: 'very short warm children background music, simple, bright, no vocals',
    lyrics: '',
    instrumental: true,
    settings
  });
}

async function testImageConnection(candidateSettings = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey
  };
  return generateImageAsset({
    type: 'model_test_image',
    aspectRatio: '1:1',
    prompt: 'simple colorful children education icon, family English channel, no text',
    settings
  });
}

async function testVideoConnection(candidateSettings = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey
  };
  return generateVideoAsset({
    title: 'model_test_video',
    prompt: 'A cute 5 second family English learning animation, children reading a picture book, warm light',
    duration: 5,
    resolution: '768P',
    aspectRatio: '16:9',
    settings
  });
}

async function testVisionModelConnection(candidateSettings = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey
  };
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 API 密钥。');
  const baseUrl = normalizeMiniMaxBaseUrl(settings.textApiBaseUrl || settings.apiBaseUrl);
  const model = 'coding-plan-vlm';
  const samplePng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/axK3xkAAAAASUVORK5CYII=';
  const result = await openAIChatCompletion({
    baseUrl,
    apiKey,
    model,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: 'Describe this image in one short Chinese sentence.' },
        { type: 'image_url', image_url: { url: `data:image/png;base64,${samplePng}` } }
      ]
    }],
    maxTokens: 120,
    temperature: 0.2,
    timeoutMs: 120000
  });
  return { success: true, baseUrl, model, reply: String(result.content).slice(0, 80) };
}

async function testSearchModelConnection(candidateSettings = {}) {
  const existing = readSettings();
  const settings = {
    ...existing,
    ...candidateSettings,
    apiKey: candidateSettings.apiKey || existing.apiKey
  };
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 API 密钥。');
  const baseUrl = normalizeMiniMaxBaseUrl(settings.textApiBaseUrl || settings.apiBaseUrl);
  const model = 'coding-plan-search';
  const result = await openAIChatCompletion({
    baseUrl,
    apiKey,
    model,
    messages: [{ role: 'user', content: 'Search or answer briefly: what is MiniMax? Reply in Chinese within 30 words.' }],
    maxTokens: 160,
    temperature: 0.2,
    timeoutMs: 120000
  });
  return { success: true, baseUrl, model, reply: String(result.content).slice(0, 100) };
}

async function testMiniMaxCapability(candidateSettings = {}, capability = '') {
  const cap = String(capability || '').trim();
  if (cap === 'text') return testTextModelConnection(candidateSettings);
  if (cap === 'speech_hd') return testModelConnection(candidateSettings);
  if (cap === 'lyrics') return testLyricsConnection(candidateSettings);
  if (cap === 'image_generation') return testImageConnection(candidateSettings);
  if (cap === 'image_understanding') return testVisionModelConnection(candidateSettings);
  if (cap === 'web_search') return testSearchModelConnection(candidateSettings);
  if (cap === 'music_v26') return testMusicConnection(candidateSettings);
  if (cap === 'music_cover') {
    return generateMusic({
      title: 'model_test_music_cover',
      prompt: 'short cheerful children song cover, warm family style',
      lyrics: '[Verse]\nGood morning, hello day\n[Chorus]\nSing and learn along the way',
      instrumental: false,
      settings: { ...candidateSettings, musicModel: 'music-cover' }
    });
  }
  if (cap === 'video_fast') {
    return generateVideoAsset({
      title: 'model_test_video_fast',
      prompt: 'Animate this simple first frame into a cute 6 second family English learning intro, child opening a picture book, bright room, gentle camera movement',
      mode: 'image',
      imagePath: sampleVideoFirstFrameDataUrl(),
      duration: 6,
      resolution: '768P',
      aspectRatio: '16:9',
      settings: { ...candidateSettings, videoModel: 'MiniMax-Hailuo-2.3-Fast' }
    });
  }
  if (cap === 'video_standard') return testVideoConnection(candidateSettings);
  throw new Error(`未知能力：${cap}`);
}

// ─── Python resolver ─────────────────────────────────────────────
function getPythonCmd() {
  if (isDev) return 'python3';
  const resolver = path.join(APP_ROOT, 'scripts', 'resolve_python.sh');
  if (fs.existsSync(resolver)) {
    try {
      const { execFileSync } = require('child_process');
      const resolved = execFileSync(resolver, { encoding: 'utf8' }).trim();
      if (resolved) return resolved;
    } catch (_) {}
  }
  return 'python3';
}

// ─── Bootstrap ───────────────────────────────────────────────────
function ensureUserDirs() {
  for (const d of [OUTPUT_DIR, INPUT_DIR, SEGMENTS_DIR, MUSIC_DIR, IMAGE_DIR, VIDEO_DIR, PREVIEW_DIR, COPY_DIR, VOXCPM_DIR]) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  }
}

// ─── Window ───────────────────────────────────────────────────────
function createWindow() {
  ensureUserDirs();

  // Icon: dev uses .icns in scripts/, packaged uses .icns in Resources/
  const iconPath = isDev
    ? path.join(APP_ROOT, 'scripts', 'FamilyEnglishChannel.icns')
    : path.join(APP_ROOT, 'icon.icns');
  const dockIconPath = isDev
    ? path.join(APP_ROOT, 'scripts', 'icon.png')
    : path.join(APP_ROOT, 'icon.png');

  if (process.platform === 'darwin' && app.dock && fs.existsSync(dockIconPath)) {
    app.dock.setIcon(dockIconPath);
  }

  const windowOptions = {
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#FAFAFA',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 12, y: 16 }
  };
  if (fs.existsSync(iconPath)) {
    windowOptions.icon = iconPath;
  }

  win = new BrowserWindow(windowOptions);

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  if (process.argv.includes('--dev')) {
    win.webContents.openDevTools();
  }

  win.on('closed', () => { win = null; });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// ─── IPC Handlers ────────────────────────────────────────────────

ipcMain.handle('generate-audio', async (event, { episode, script, voices }) => {
  return new Promise((resolve, reject) => {
    ensureUserDirs();
    const settings = readSettings();
    if (!settings.apiKey) {
      reject(new Error('MiniMax API key is not configured.'));
      return;
    }

    const status = getSystemStatus();
    if (!status.ffmpeg || !status.ffprobe) {
      reject(new Error('ffmpeg and ffprobe are required. Please install ffmpeg before generating audio.'));
      return;
    }

    const normalizedEpisode = String(episode || '').replace(/\D/g, '').padStart(3, '0');
    const existingOutputs = [
      path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_master.mp3`),
      path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_master.wav`),
      path.join(OUTPUT_DIR, `episode_${normalizedEpisode}.srt`),
      path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_transcript.txt`),
      path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_metadata.json`)
    ];
    if (existingOutputs.some((filePath) => fs.existsSync(filePath))) {
      reject(new Error(`第 ${normalizedEpisode} 集已存在，请使用新的剧集编号，避免覆盖。`));
      return;
    }

    const scriptPath = path.join(INPUT_DIR, `episode_${normalizedEpisode}_script.txt`);
    fs.writeFileSync(scriptPath, script, 'utf8');

    const pythonCmd = getPythonCmd();
    const args = [PYTHON_SCRIPT, normalizedEpisode];
    const toolDirs = [status.ffmpeg, status.ffprobe]
      .filter(Boolean)
      .map((toolPath) => path.dirname(toolPath));
    const envPath = [...new Set([...toolDirs, process.env.PATH || ''])].join(path.delimiter);
    const env = {
      ...process.env,
      PATH: envPath,
      MINIMAX_API_KEY: settings.apiKey,
      MINIMAX_BASE_URL: normalizeMiniMaxBaseUrl(settings.apiBaseUrl),
      MINIMAX_GROUP_ID: settings.groupId,
      FEC_INPUT_DIR: INPUT_DIR,
      FEC_OUTPUT_DIR: OUTPUT_DIR,
      FEC_SEGMENTS_DIR: SEGMENTS_DIR,
      FEC_MODEL: voices.model || settings.model || 'speech-2.8-hd',
      FEC_OUTPUT_MP3: voices.outputs?.mp3,
      FEC_OUTPUT_WAV: voices.outputs?.wav,
      FEC_OUTPUT_SRT: voices.outputs?.srt,
      FEC_OUTPUT_TXT: voices.outputs?.txt,
      FEC_ROLES_JSON: JSON.stringify(voices.roles || []),
      FEC_VOICE_MOM: voices.mom?.voiceId || voices.mom,
      FEC_SPEED_MOM: voices.mom?.speed,
      FEC_PAUSE_MOM: voices.mom?.pause,
      FEC_VOICE_DYSON: voices.dyson?.voiceId || voices.dyson,
      FEC_SPEED_DYSON: voices.dyson?.speed,
      FEC_PAUSE_DYSON: voices.dyson?.pause,
      FEC_VOICE_DANE: voices.dane?.voiceId || voices.dane,
      FEC_SPEED_DANE: voices.dane?.speed,
      FEC_PAUSE_DANE: voices.dane?.pause,
      FEC_CUSTOM_VOICES_JSON: JSON.stringify(settings.customVoices || [])
    };
    Object.keys(env).forEach((key) => {
      if (env[key] === undefined || env[key] === null) delete env[key];
      else env[key] = String(env[key]);
    });

    const proc = spawn(pythonCmd, args, { env });
    activeGeneration = proc;
    let stderr = '';

    proc.stdout.on('data', (data) => {
      const text = data.toString();
      const pctMatch = text.match(/\((\d+)%\)/);
      const progMatch = text.match(/Progress: (\d+)\/(\d+) \((\d+)%\)/);
      if (progMatch) {
        event.sender.send('generation-progress', {
          percent: parseInt(progMatch[3]),
          line: `Progress: ${progMatch[1]}/${progMatch[2]} (${progMatch[3]}%)`
        });
      } else if (pctMatch) {
        event.sender.send('generation-progress', { percent: parseInt(pctMatch[1]), line: text.trim() });
      } else if (text.trim()) {
        event.sender.send('generation-progress', { percent: 0, line: text.trim() });
      }
    });

    proc.stderr.on('data', (data) => { stderr += data.toString(); });

    proc.on('close', (code) => {
      if (activeGeneration === proc) activeGeneration = null;
      if (code === 0) resolve({ success: true });
      else reject(new Error(stderr || `Exit ${code}`));
    });
    proc.on('error', (err) => {
      if (activeGeneration === proc) activeGeneration = null;
      reject(err);
    });
  });
});

let activeGeneration = null;

ipcMain.handle('cancel-generation', async () => {
  if (!activeGeneration) return false;
  activeGeneration.kill();
  activeGeneration = null;
  return true;
});

ipcMain.handle('open-file', async (event, filePath) => {
  shell.openPath(filePath);
});

ipcMain.handle('open-folder', async (event, folderPath) => {
  shell.openPath(folderPath);
});

ipcMain.handle('save-dialog', async (event, { defaultName }) => {
  const result = await dialog.showSaveDialog(win, {
    defaultPath: defaultName,
    filters: [{ name: 'Audio', extensions: ['mp3'] }, { name: 'All Files', extensions: ['*'] }]
  });
  return result.filePath;
});

ipcMain.handle('select-voice-clone-audio', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: '选择用于复刻音色的参考音频或视频',
    properties: ['openFile'],
    filters: [
      { name: 'Audio / Video', extensions: ['mp3', 'm4a', 'wav', 'mp4', 'mov', 'm4v'] },
      { name: 'Audio', extensions: ['mp3', 'm4a', 'wav'] },
      { name: 'Video', extensions: ['mp4', 'mov', 'm4v'] }
    ]
  });
  return result.canceled ? '' : result.filePaths[0];
});

ipcMain.handle('select-video-reference-image', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: '选择图生视频参考图片',
    properties: ['openFile'],
    filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
  });
  return result.canceled ? '' : result.filePaths[0];
});

ipcMain.handle('select-copywriting-media', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: '选择要提取文案的音频或视频',
    properties: ['openFile'],
    filters: [
      { name: 'Audio / Video', extensions: ['mp3', 'm4a', 'wav', 'mp4', 'mov', 'm4v'] },
      { name: 'Audio', extensions: ['mp3', 'm4a', 'wav'] },
      { name: 'Video', extensions: ['mp4', 'mov', 'm4v'] }
    ]
  });
  return result.canceled ? '' : result.filePaths[0];
});

ipcMain.handle('get-output-dir', async () => OUTPUT_DIR);
ipcMain.handle('get-input-dir',  async () => INPUT_DIR);
ipcMain.handle('get-music-dir', async () => MUSIC_DIR);
ipcMain.handle('get-image-dir', async () => IMAGE_DIR);
ipcMain.handle('get-video-dir', async () => VIDEO_DIR);
ipcMain.handle('get-system-status', async () => getSystemStatus());

function listLocalAssets(dir, extensions) {
  ensureDir(dir);
  return fs.readdirSync(dir)
    .filter((name) => extensions.includes(path.extname(name).toLowerCase()))
    .map((name) => {
      const filePath = path.join(dir, name);
      const stat = fs.statSync(filePath);
      return {
        name,
        path: filePath,
        size: stat.size,
        mtimeMs: stat.mtimeMs
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function summarizeEpisodeText(text, maxChars = 90) {
  return String(text || '')
    .split('\n')
    .map((line) => line.replace(/^\[[^\]]+\]\s*/, '').replace(/^(Mom|Dyson|Dane):\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 6)
    .join(' ')
    .replace(/\s+/g, ' ')
    .slice(0, maxChars)
    .trim();
}

ipcMain.handle('list-music-assets', async () => {
  return listLocalAssets(MUSIC_DIR, ['.mp3', '.wav', '.m4a']);
});

ipcMain.handle('list-image-assets', async () => {
  return listLocalAssets(IMAGE_DIR, ['.png', '.jpg', '.jpeg', '.webp']);
});

ipcMain.handle('list-video-assets', async () => {
  return listLocalAssets(VIDEO_DIR, ['.mp4', '.mov', '.webm']);
});

function assertInsideAllowedDir(filePath, allowedDirs) {
  const resolved = path.resolve(filePath);
  const allowed = allowedDirs.some((dir) => {
    const root = path.resolve(dir);
    return resolved === root || resolved.startsWith(root + path.sep);
  });
  if (!allowed) throw new Error('拒绝删除应用数据目录之外的文件。');
  return resolved;
}

function unlinkIfExists(filePath) {
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

ipcMain.handle('delete-file', async (event, filePath) => {
  const resolved = assertInsideAllowedDir(filePath, [OUTPUT_DIR, MUSIC_DIR, IMAGE_DIR, VIDEO_DIR, SEGMENTS_DIR, INPUT_DIR]);
  unlinkIfExists(resolved);
  return true;
});

ipcMain.handle('delete-episode', async (event, episode) => {
  const num = String(episode || '').replace(/\D/g, '').padStart(3, '0');
  if (!/^\d{3}$/.test(num)) throw new Error('剧集编号无效。');
  const files = [
    path.join(OUTPUT_DIR, `episode_${num}_master.mp3`),
    path.join(OUTPUT_DIR, `episode_${num}_master.wav`),
    path.join(OUTPUT_DIR, `episode_${num}.srt`),
    path.join(OUTPUT_DIR, `episode_${num}_transcript.txt`),
    path.join(OUTPUT_DIR, `episode_${num}_metadata.json`),
    path.join(INPUT_DIR, `episode_${num}_script.txt`)
  ];
  if (fs.existsSync(SEGMENTS_DIR)) {
    fs.readdirSync(SEGMENTS_DIR)
      .filter((name) => name.includes(`episode_${num}`) || name.startsWith(`${num}_`))
      .forEach((name) => files.push(path.join(SEGMENTS_DIR, name)));
  }
  files.forEach((filePath) => {
    assertInsideAllowedDir(filePath, [OUTPUT_DIR, SEGMENTS_DIR, INPUT_DIR]);
    unlinkIfExists(filePath);
  });
  return true;
});

ipcMain.handle('list-episodes', async () => {
  if (!fs.existsSync(OUTPUT_DIR)) return [];
  const files = fs.readdirSync(OUTPUT_DIR);
  const episodes = {};
  for (const f of files) {
    const m = f.match(/^episode_(\d+)_master\.(mp3|wav)$/);
    if (m) { episodes[m[1]] = episodes[m[1]] || {}; episodes[m[1]][m[2]] = path.join(OUTPUT_DIR, f); }
    const srtM = f.match(/^episode_(\d+)\.srt$/);
    if (srtM) { episodes[srtM[1]] = episodes[srtM[1]] || {}; episodes[srtM[1]].srt = path.join(OUTPUT_DIR, f); }
    const txtM = f.match(/^episode_(\d+)_transcript\.txt$/);
    if (txtM) { episodes[txtM[1]] = episodes[txtM[1]] || {}; episodes[txtM[1]].transcript = path.join(OUTPUT_DIR, f); }
    const metaM = f.match(/^episode_(\d+)_metadata\.json$/);
    if (metaM) {
      episodes[metaM[1]] = episodes[metaM[1]] || {};
      const metadataPath = path.join(OUTPUT_DIR, f);
      episodes[metaM[1]].metadata = metadataPath;
      try {
        const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
        episodes[metaM[1]].duration = metadata.final_duration_s || 0;
        episodes[metaM[1]].lineCount = Array.isArray(metadata.segments) ? metadata.segments.length : 0;
        episodes[metaM[1]].model = metadata.api_model_used || '';
        episodes[metaM[1]].summary = metadata.topic_summary || '';
      } catch (_) {}
    }
  }
  Object.entries(episodes).forEach(([num, episode]) => {
    if (!episode.summary && episode.transcript && fs.existsSync(episode.transcript)) {
      try {
        const text = fs.readFileSync(episode.transcript, 'utf8');
        episode.summary = summarizeEpisodeText(text);
      } catch (_) {}
    }
    if (!episode.summary && episode.metadata && fs.existsSync(episode.metadata)) {
      try {
        const metadata = JSON.parse(fs.readFileSync(episode.metadata, 'utf8'));
        if (Array.isArray(metadata.segments)) {
          episode.summary = summarizeEpisodeText(metadata.segments.map(seg => seg.text).join('\n'));
        }
      } catch (_) {}
    }
  });
  return Object.entries(episodes)
    .map(([num, f2]) => ({ number: num, ...f2 }))
    .sort((a, b) => parseInt(b.number) - parseInt(a.number));
});

ipcMain.handle('get-settings', async () => {
  return publicSettings();
});

ipcMain.handle('test-model-connection', async (event, settings) => {
  return testModelConnection(settings);
});

ipcMain.handle('test-text-model-connection', async (event, settings) => {
  return testTextModelConnection(settings);
});

ipcMain.handle('test-lyrics-connection', async (event, settings) => {
  return testLyricsConnection(settings);
});

ipcMain.handle('test-music-connection', async (event, settings) => {
  return testMusicConnection(settings);
});

ipcMain.handle('test-image-connection', async (event, settings) => {
  return testImageConnection(settings);
});

ipcMain.handle('test-video-connection', async (event, settings) => {
  return testVideoConnection(settings);
});

ipcMain.handle('test-minimax-capability', async (event, { settings, capability }) => {
  return testMiniMaxCapability(settings, capability);
});

ipcMain.handle('preview-voice', async (event, { settings, options }) => {
  return synthesizeVoicePreview(settings, options);
});

ipcMain.handle('clone-voice', async (event, { settings, options }) => {
  return cloneVoice(settings, options);
});

ipcMain.handle('generate-voxcpm-voice', async (event, { settings, options }) => {
  return generateVoxCpmVoice(settings, options);
});

ipcMain.handle('generate-script', async (event, options) => {
  return generateSituationScript(options);
});

ipcMain.handle('generate-lyrics', async (event, options) => {
  return generateLyrics(options);
});

ipcMain.handle('generate-music', async (event, options) => {
  return generateMusic(options);
});

ipcMain.handle('generate-image-asset', async (event, options) => {
  return generateImageAsset(options);
});

ipcMain.handle('generate-video-asset', async (event, options) => {
  return generateVideoAsset(options);
});

ipcMain.handle('extract-copywriting', async (event, options) => {
  return extractCopywriting(options);
});

ipcMain.handle('save-settings', async (event, settings) => {
  const dir = path.dirname(SETTINGS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const existing = readSettings();
  const next = {
    ...existing,
    ...settings,
    apiKey: settings.apiKey ? settings.apiKey : existing.apiKey,
    textApiBaseUrl: settings.apiBaseUrl || existing.apiBaseUrl,
    musicApiBaseUrl: settings.apiBaseUrl || existing.apiBaseUrl,
    imageApiBaseUrl: settings.apiBaseUrl || existing.apiBaseUrl,
    videoApiBaseUrl: settings.apiBaseUrl || existing.apiBaseUrl,
    voiceCloneApiBaseUrl: '',
    voiceCloneApiKey: ''
  };
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2), 'utf8');
  return true;
});

ipcMain.handle('get-app-version', async () => app.getVersion());
