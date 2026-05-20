const http = require('http');
const { URL } = require('url');
const path = require('path');
const fs = require('fs');
const { spawn, execFileSync } = require('child_process');

const APP_ROOT = path.join(__dirname, '..');
const RENDERER_DIR = path.join(__dirname, 'renderer');
const DATA_DIR = process.env.FEC_DATA_DIR || path.join(APP_ROOT, 'family_english_audio');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const OUTPUT_DIR = path.join(DATA_DIR, 'output');
const INPUT_DIR = path.join(DATA_DIR, 'input');
const SEGMENTS_DIR = path.join(DATA_DIR, 'segments');
const MUSIC_DIR = path.join(DATA_DIR, 'music');
const IMAGE_DIR = path.join(DATA_DIR, 'images');
const VIDEO_DIR = path.join(DATA_DIR, 'videos');
const PREVIEW_DIR = path.join(DATA_DIR, 'previews');
const PYTHON_SCRIPT = path.join(APP_ROOT, 'scripts', 'generate_audio.py');
const PORT = Number(process.env.PORT || 8080);

function defaultSettings() {
  return {
    apiKey: process.env.MINIMAX_API_KEY || '',
    apiBaseUrl: process.env.MINIMAX_BASE_URL || 'https://ai.xunlian.co/v1',
    textApiBaseUrl: process.env.MINIMAX_TEXT_BASE_URL || process.env.MINIMAX_BASE_URL || 'https://ai.xunlian.co/v1',
    musicApiBaseUrl: process.env.MINIMAX_MUSIC_BASE_URL || process.env.MINIMAX_BASE_URL || 'https://ai.xunlian.co/v1',
    imageApiBaseUrl: process.env.MINIMAX_IMAGE_BASE_URL || process.env.MINIMAX_BASE_URL || 'https://ai.xunlian.co/v1',
    videoApiBaseUrl: process.env.MINIMAX_VIDEO_BASE_URL || process.env.MINIMAX_BASE_URL || 'https://ai.xunlian.co/v1',
    groupId: process.env.MINIMAX_GROUP_ID || '',
    model: process.env.MINIMAX_TTS_MODEL || 'speech-2.8-hd',
    textModel: process.env.MINIMAX_TEXT_MODEL || 'MiniMax-M2.7',
    musicModel: process.env.MINIMAX_MUSIC_MODEL || 'music-2.6',
    imageModel: process.env.MINIMAX_IMAGE_MODEL || 'image-01',
    videoModel: process.env.MINIMAX_VIDEO_MODEL || 'MiniMax-Hailuo-2.3',
    customVoices: [],
    voices: {
      mom: { voiceId: 'English_CalmWoman', speed: 0.93, pause: 300 },
      dyson: { voiceId: 'clever_boy', speed: 0.96, pause: 280 },
      dane: { voiceId: 'cute_boy', speed: 0.86, pause: 350 }
    }
  };
}

function normalizeMusicModel(model) {
  const value = String(model || '').trim();
  if (!value || value === 'music-2.5') return 'music-2.6';
  return value;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function ensureDirs() {
  [DATA_DIR, OUTPUT_DIR, INPUT_DIR, SEGMENTS_DIR, MUSIC_DIR, IMAGE_DIR, VIDEO_DIR, PREVIEW_DIR].forEach(ensureDir);
}

function readSettings() {
  const base = defaultSettings();
  const settings = fs.existsSync(SETTINGS_PATH)
    ? { ...base, ...JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8')) }
    : base;
  const apiBaseUrl = settings.apiBaseUrl || 'https://ai.xunlian.co/v1';
  return {
    ...settings,
    apiBaseUrl,
    textApiBaseUrl: apiBaseUrl,
    musicApiBaseUrl: apiBaseUrl,
    imageApiBaseUrl: apiBaseUrl,
    videoApiBaseUrl: apiBaseUrl,
    musicModel: normalizeMusicModel(settings.musicModel)
  };
}

function writeSettings(settings) {
  ensureDir(path.dirname(SETTINGS_PATH));
  const existing = readSettings();
  const apiBaseUrl = settings.apiBaseUrl || existing.apiBaseUrl;
  const next = {
    ...existing,
    ...settings,
    apiKey: settings.apiKey ? settings.apiKey : existing.apiKey,
    apiBaseUrl,
    textApiBaseUrl: apiBaseUrl,
    musicApiBaseUrl: apiBaseUrl,
    imageApiBaseUrl: apiBaseUrl,
    videoApiBaseUrl: apiBaseUrl,
    musicModel: normalizeMusicModel(settings.musicModel)
  };
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2), 'utf8');
}

function publicSettings(settings = readSettings()) {
  const { apiKey, ...rest } = settings;
  return { ...rest, hasApiKey: Boolean(apiKey) };
}

function normalizeMiniMaxBaseUrl(value) {
  const raw = (value || 'https://api.minimaxi.com/v1').trim();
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
    return raw;
  }
  if (kind === 'image') {
    if (normalized === 'image-01' || normalized === 'image-01-live') return 'gpt-image-2';
    if (normalized.startsWith('gpt-image-')) return raw;
    return raw;
  }
  if (kind === 'music') {
    if (normalized === 'music-2.6') return 'gpt-music-1';
    if (normalized === 'music-cover') return 'gpt-music-2';
    if (normalized === 'write_full_song') return 'gpt-music-1';
    if (normalized.startsWith('gpt-music-')) return raw;
    return raw;
  }
  if (kind === 'video') {
    if (normalized === 'minimax-hailuo-2.3-fast') return 'gpt-video-1-fast';
    if (normalized === 'minimax-hailuo-2.3') return 'gpt-video-1';
    if (normalized.startsWith('gpt-video-')) return raw;
    return raw;
  }
  return raw;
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
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        max_completion_tokens: maxTokens
      })
    });
    const raw = await resp.text();
    let data = {};
    try { data = JSON.parse(raw); } catch (_) { throw new Error(`接口返回的不是 JSON（HTTP ${resp.status}）：${raw.slice(0, 180)}`); }
    if (!resp.ok) {
      const message = data?.error?.message || raw.slice(0, 200);
      if (/no available accounts/i.test(message)) {
        throw new Error(`中转站已识别该模型，但当前 API Key/分组没有可用账号：${message}`);
      }
      throw new Error(`HTTP ${resp.status}: ${message}`);
    }
    const content = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.message?.reasoning_content || data?.choices?.[0]?.text || '';
    if (!content) throw new Error('文本模型没有返回内容。');
    return { content, data };
  } finally {
    clearTimeout(timeout);
  }
}

async function openAIImageGeneration({ baseUrl, apiKey, model, prompt, size = '1024x1024', timeoutMs = 180000 }) {
  const apiBaseUrl = normalizeOpenAIBaseUrl(baseUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${apiBaseUrl}/images/generations`, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt, n: 1, size })
    });
    const raw = await resp.text();
    let data = {};
    try { data = JSON.parse(raw); } catch (_) { throw new Error(`接口返回的不是 JSON（HTTP ${resp.status}）：${raw.slice(0, 180)}`); }
    if (!resp.ok) {
      const message = data?.error?.message || raw.slice(0, 200);
      if (/no available/i.test(message)) throw new Error(`中转站已识别图片接口，但当前 API Key/分组没有可用账号：${message}`);
      throw new Error(`HTTP ${resp.status}: ${message}`);
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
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

async function relayModelTest({ baseUrl, apiKey, model, prompt = 'Reply with OK.' }) {
  const result = await openAIChatCompletion({
    baseUrl,
    apiKey,
    model,
    messages: [{ role: 'user', content: prompt }],
    maxTokens: 64,
    temperature: 0,
    timeoutMs: 60000
  });
  return { success: true, model, reply: String(result.content).slice(0, 80) };
}

function extractRelayMedia(content, kind) {
  const text = String(content || '').trim();
  const candidates = [];
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const data = JSON.parse(jsonMatch[0]);
      candidates.push(
        data.url,
        data.image_url,
        data.imageUrl,
        data.audio_url,
        data.audioUrl,
        data.music_url,
        data.musicUrl,
        data.base64,
        data.image_base64,
        data.audio_base64,
        data.b64_json
      );
    } catch (_) {}
  }
  candidates.push(...(text.match(/https?:\/\/\S+/g) || []).map(url => url.replace(/[),，。"'`]+$/g, '')));
  const dataUrl = text.match(/data:(image|audio)\/[^;]+;base64,[A-Za-z0-9+/=]+/);
  if (dataUrl) candidates.push(dataUrl[0]);
  const value = candidates.find(Boolean);
  if (!value) {
    throw new Error(`中转站 ${kind} 模型已响应，但没有返回可保存的 URL 或 base64 文件数据。返回内容：${text.slice(0, 160)}`);
  }
  return String(value);
}

function pickMediaFromJson(data) {
  const first = Array.isArray(data?.data) ? data.data[0] : data?.data;
  return first?.url || first?.audio_url || first?.music_url || first?.video_url || first?.b64_json || first?.base64 ||
    data?.url || data?.audio_url || data?.music_url || data?.video_url || data?.file_url ||
    data?.audio_base64 || data?.image_base64 || data?.video_base64 || data?.base64;
}

async function generateRelayLyrics(settings, options) {
  const result = await openAIChatCompletion({
    baseUrl: settings.textApiBaseUrl || settings.apiBaseUrl || settings.musicApiBaseUrl,
    apiKey: settings.apiKey,
    model: settings.textModel || 'MiniMax-M2.7',
    messages: [
      { role: 'system', content: 'Write clean children song lyrics only. Do not add explanations.' },
      { role: 'user', content: `${options.topic}\nStyle: ${options.style}\nWrite simple English lyrics for kids. Include a catchy chorus.` }
    ],
    maxTokens: 1200,
    temperature: 0.7,
    timeoutMs: 120000
  });
  return { lyrics: String(result.content).trim(), model: settings.textModel || 'MiniMax-M2.7', requestedModel: settings.lyricsModel || 'write_full_song' };
}

function safeName(value, fallback = 'asset') {
  return String(value || fallback).trim().replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64) || fallback;
}

function sampleVideoFirstFrameDataUrl() {
  return 'https://filecdn.minimax.chat/public/85c96368-6ead-4eae-af9c-116be878eac3.png';
}

function sendJson(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function ok(res, data) {
  sendJson(res, { ok: true, data });
}

function fail(res, err, status = 500) {
  sendJson(res, { ok: false, error: err?.message || String(err) }, status);
}

function readBody(req, limit = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('请求体过大。'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      resolve(raw ? JSON.parse(raw) : {});
    });
    req.on('error', reject);
  });
}

async function minimaxJsonRequest({ baseUrl, apiKey, pathName, body, timeoutMs = 120000 }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${baseUrl}${pathName}`, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const raw = await resp.text();
    let data = {};
    try { data = JSON.parse(raw); } catch (_) { throw new Error(`接口返回的不是 JSON（HTTP ${resp.status}）：${raw.slice(0, 180)}`); }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${data?.base_resp?.status_msg || data?.error?.message || raw.slice(0, 200)}`);
    const statusCode = data?.base_resp?.status_code;
    if (typeof statusCode === 'number' && statusCode !== 0) throw new Error(data?.base_resp?.status_msg || `接口状态码 ${statusCode}`);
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
    Object.entries(query).forEach(([key, value]) => value !== undefined && value !== null && value !== '' && url.searchParams.set(key, String(value)));
    const resp = await fetch(url.toString(), { method: 'GET', signal: controller.signal, headers: { Authorization: `Bearer ${apiKey}` } });
    const raw = await resp.text();
    let data = {};
    try { data = JSON.parse(raw); } catch (_) { throw new Error(`接口返回的不是 JSON（HTTP ${resp.status}）：${raw.slice(0, 180)}`); }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${data?.base_resp?.status_msg || data?.error?.message || raw.slice(0, 200)}`);
    const statusCode = data?.base_resp?.status_code;
    if (typeof statusCode === 'number' && statusCode !== 0) throw new Error(data?.base_resp?.status_msg || `接口状态码 ${statusCode}`);
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function downloadToFile(url, filePath) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`下载文件失败：HTTP ${resp.status}`);
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, Buffer.from(await resp.arrayBuffer()));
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

function browserLocalAsset(media, filename, mimeType) {
  const safeFilename = safeName(path.basename(filename, path.extname(filename)), 'asset') + path.extname(filename);
  const value = String(media || '');
  if (/^https?:\/\//i.test(value)) {
    return {
      filePath: value,
      sourceUrl: value,
      downloadUrl: `/api/proxy-download?url=${encodeURIComponent(value)}&filename=${encodeURIComponent(safeFilename)}`,
      filename: safeFilename,
      browserLocalOnly: true
    };
  }
  const dataUrl = value.startsWith('data:')
    ? value
    : `data:${mimeType};base64,${value.replace(/^data:[^;]+;base64,/, '')}`;
  return {
    filePath: dataUrl,
    sourceUrl: '',
    downloadUrl: dataUrl,
    filename: safeFilename,
    browserLocalOnly: true
  };
}

function browserLocalBufferAsset(buffer, filename, mimeType) {
  const safeFilename = safeName(path.basename(filename, path.extname(filename)), 'asset') + path.extname(filename);
  const dataUrl = `data:${mimeType};base64,${Buffer.from(buffer).toString('base64')}`;
  return {
    filePath: dataUrl,
    sourceUrl: '',
    downloadUrl: dataUrl,
    filename: safeFilename,
    browserLocalOnly: true
  };
}

function getMergedSettings(candidate = {}) {
  const saved = readSettings();
  return {
    ...saved,
    ...candidate,
    apiKey: candidate.apiKey || saved.apiKey,
    musicModel: normalizeMusicModel(candidate.musicModel || saved.musicModel),
    voices: {
      ...saved.voices,
      ...(candidate.voices || {})
    }
  };
}

async function synthesizeVoicePreview(candidateSettings = {}, options = {}) {
  const settings = getMergedSettings(candidateSettings);
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 MiniMax API 密钥。');
  const apiBaseUrl = normalizeMiniMaxBaseUrl(settings.apiBaseUrl);
  const model = (settings.model || 'speech-2.8-hd').trim();
  const role = String(options.role || 'mom').trim();
  const roleConfig = settings.voices?.[role] || {};
  const voiceId = String(options.voiceId || roleConfig.voiceId || 'English_CalmWoman').trim();
  const speed = Number(options.speed || roleConfig.speed || 1);
  const text = String(options.text || 'Hello, this is my voice preview. Welcome to Family English Studio.').trim();
  const localOnly = options.storeOnServer === false;
  if (isXunlianRelayUrl(apiBaseUrl)) {
    const filename = `${Date.now()}_${safeName(role)}_${safeName(voiceId)}.mp3`;
    const filePath = path.join(PREVIEW_DIR, filename);
    const { contentType, buffer } = await openAIBinaryRequest({
      baseUrl: apiBaseUrl,
      apiKey,
      pathName: '/audio/speech',
      featureName: '语音',
      body: { model: relayEndpointModel('speech', model), voice: voiceId, input: text, response_format: 'mp3', speed },
      timeoutMs: 120000
    });
    if (/json/.test(contentType)) {
      const raw = buffer.toString('utf8');
      let data = {};
      try { data = JSON.parse(raw); } catch (_) {}
      const media = pickMediaFromJson(data);
      if (!media) throw new Error(`语音接口没有返回音频 URL 或音频数据：${raw.slice(0, 180)}`);
      if (localOnly) {
        return { success: true, ...browserLocalAsset(media, filename, 'audio/mpeg'), model, voiceId, hasAudio: true, relayMode: true };
      }
      if (/^https?:\/\//.test(media)) await downloadToFile(media, filePath);
      else writeBase64File(media, filePath);
      return { success: true, filePath, model, voiceId, hasAudio: true, relayMode: true, sourceUrl: /^https?:\/\//.test(media) ? media : '' };
    }
    if (/text/.test(contentType)) {
      throw new Error(`语音接口没有返回音频文件（${contentType}）：${buffer.toString('utf8').slice(0, 180)}`);
    }
    if (localOnly) {
      return { success: true, ...browserLocalBufferAsset(buffer, filename, contentType || 'audio/mpeg'), model, voiceId, hasAudio: true, relayMode: true };
    }
    ensureDir(path.dirname(filePath));
    fs.writeFileSync(filePath, buffer);
    return { success: true, filePath, model, voiceId, hasAudio: true, relayMode: true };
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
  const filename = `${Date.now()}_${safeName(role)}_${safeName(voiceId)}.mp3`;
  const filePath = path.join(PREVIEW_DIR, filename);
  if (audio) {
    if (localOnly) return { success: true, ...browserLocalBufferAsset(Buffer.from(String(audio), 'hex'), filename, 'audio/mpeg'), model, voiceId, hasAudio: true };
    writeHexFile(audio, filePath);
  } else if (b64) {
    if (localOnly) return { success: true, ...browserLocalAsset(b64, filename, 'audio/mpeg'), model, voiceId, hasAudio: true };
    writeBase64File(b64, filePath);
  }
  else throw new Error('语音接口返回成功，但没有返回音频数据。');
  return { success: true, filePath, model, voiceId, hasAudio: true };
}

async function testModelConnection(candidateSettings = {}, options = {}) {
  const settings = getMergedSettings(candidateSettings);
  const mom = settings.voices?.mom || {};
  return synthesizeVoicePreview(settings, {
    ...options,
    role: 'mom',
    voiceId: mom.voiceId || 'English_CalmWoman',
    speed: mom.speed || 1,
    text: 'Hi.'
  });
}

async function generateScript(options = {}) {
  const settings = getMergedSettings(options.settings || {});
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 MiniMax API 密钥。');
  const topic = String(options.topic || '').trim() || 'a warm family English moment';
  const level = String(options.level || 'A1-A2');
  const lineCount = Math.max(8, Math.min(40, Number(options.lineCount) || 18));
  const messages = [
    { role: 'system', content: 'Write only dialogue lines in this exact format: Mom: ... Dyson: ... Dane: ... Use simple natural English for a family English learning audio episode.' },
    { role: 'user', content: `Topic: ${topic}\nLevel: ${level}\nLines: ${lineCount}\nCharacters: Mom, Dyson, Dane.` }
  ];
  const baseUrl = normalizeMiniMaxBaseUrl(settings.textApiBaseUrl || settings.apiBaseUrl);
  if (isXunlianRelayUrl(baseUrl)) {
    const result = await openAIChatCompletion({
      baseUrl,
      apiKey,
      model: settings.textModel || 'MiniMax-M2.7',
      messages,
      maxTokens: 1800,
      timeoutMs: 120000
    });
    return { script: String(result.content).trim(), model: settings.textModel || 'MiniMax-M2.7' };
  }
  const data = await minimaxJsonRequest({
    baseUrl,
    apiKey,
    pathName: '/text/chatcompletion_v2',
    body: {
      model: settings.textModel || 'MiniMax-M2.7',
      messages,
      max_completion_tokens: 1800
    },
    timeoutMs: 120000
  });
  const script = data?.choices?.[0]?.message?.content || data?.reply || data?.output_text || '';
  if (!script) throw new Error('文本模型没有返回剧本内容。');
  return { script: String(script).trim(), model: settings.textModel || 'MiniMax-M2.7' };
}

async function generateLyrics(options = {}) {
  const settings = getMergedSettings(options.settings || {});
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 MiniMax API 密钥。');
  const lyricsBaseUrl = normalizeMiniMaxBaseUrl(settings.musicApiBaseUrl || settings.textApiBaseUrl || settings.apiBaseUrl);
  const topic = String(options.topic || '').trim() || 'a warm family English song';
  const style = String(options.style || '').trim() || 'bright children song, simple English, warm family feeling';
  const data = await minimaxJsonRequest({
    baseUrl: lyricsBaseUrl,
    apiKey,
    pathName: '/lyrics/generations',
    body: { model: 'write_full_song', mode: 'write_full_song', prompt: `${topic}\nStyle: ${style}\nWrite simple English lyrics for kids. Include a catchy chorus.` }
  });
  const lyrics = data?.lyrics || data?.data?.lyrics || data?.data?.text || data?.choices?.[0]?.message?.content || '';
  if (!lyrics) throw new Error('歌词接口没有返回可用歌词。');
  return { lyrics: String(lyrics).trim(), model: 'lyrics_generation' };
}

async function generateMusic(options = {}) {
  const settings = getMergedSettings(options.settings || {});
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 MiniMax API 密钥。');
  const musicBaseUrl = normalizeMiniMaxBaseUrl(settings.musicApiBaseUrl || settings.apiBaseUrl);
  const model = (settings.musicModel || 'music-2.6').trim();
  const title = safeName(options.title || options.kind || 'music');
  const prompt = String(options.prompt || '').trim() || 'warm, bright, playful family English background music';
  const lyrics = String(options.lyrics || '').trim();
  const instrumental = Boolean(options.instrumental);
  const effectiveLyrics = instrumental ? '' : lyrics || '[Verse]\nHello colors, hello day\nWe learn English as we play\n[Chorus]\nSing along, bright and clear\nFamily English brings us near';
  if (isXunlianRelayUrl(musicBaseUrl)) {
    const relayLyrics = instrumental ? '[Instrumental]\nNo vocals. No lyrics.' : effectiveLyrics;
    const relayPrompt = instrumental ? `${prompt}\nNo vocals. No lyrics. Instrumental background music only.` : prompt;
    const data = await openAIJsonRequest({
      baseUrl: musicBaseUrl,
      apiKey,
      pathName: '/music/generations',
      featureName: '音乐',
      body: { model: relayEndpointModel('music', model), prompt: relayPrompt, lyrics: relayLyrics, is_instrumental: false, output_format: 'mp3' },
      timeoutMs: 300000
    });
    const media = pickMediaFromJson(data);
    if (!media) throw new Error('音乐接口没有返回音频 URL 或音频数据。');
    if (options.storeOnServer === false) {
      return { ...browserLocalAsset(media, `${Date.now()}_${title}.mp3`, 'audio/mpeg'), model, compatibilityMode: instrumental ? 'xunlian-instrumental-via-lyrics' : '' };
    }
    const filePath = path.join(MUSIC_DIR, `${Date.now()}_${title}.mp3`);
    if (/^https?:\/\//.test(media)) await downloadToFile(media, filePath);
    else writeBase64File(media, filePath);
    return { filePath, model, sourceUrl: /^https?:\/\//.test(media) ? media : '', compatibilityMode: instrumental ? 'xunlian-instrumental-via-lyrics' : '' };
  }
  const data = await minimaxJsonRequest({
    baseUrl: musicBaseUrl,
    apiKey,
    pathName: '/music_generation',
    body: { model, prompt, lyrics: effectiveLyrics, is_instrumental: instrumental, output_format: 'hex', audio_setting: { sample_rate: 44100, bitrate: 256000, format: 'mp3' } },
    timeoutMs: 300000
  });
  const url = data?.data?.audio_url || data?.audio_url || data?.music_url || data?.data?.music_url;
  const audio = data?.data?.audio || data?.audio || data?.data?.audio_hex;
  const b64 = data?.data?.audio_base64 || data?.audio_base64;
  if (options.storeOnServer === false) {
    const media = url || audio || b64;
    if (!media) throw new Error('音乐接口没有返回音频 URL 或音频数据。');
    return { ...browserLocalAsset(media, `${Date.now()}_${title}.mp3`, 'audio/mpeg'), model };
  }
  const filePath = path.join(MUSIC_DIR, `${Date.now()}_${title}.mp3`);
  if (url) await downloadToFile(url, filePath);
  else if (audio) writeHexFile(audio, filePath);
  else if (b64) writeBase64File(b64, filePath);
  else throw new Error('音乐接口没有返回音频 URL 或音频数据。');
  return { filePath, model, sourceUrl: url || '' };
}

async function generateImageAsset(options = {}) {
  const settings = getMergedSettings(options.settings || {});
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 MiniMax API 密钥。');
  const imageBaseUrl = normalizeMiniMaxBaseUrl(settings.imageApiBaseUrl || settings.apiBaseUrl);
  const model = (settings.imageModel || 'image-01').trim();
  const type = safeName(options.type || 'image');
  const prompt = String(options.prompt || '').trim();
  if (!prompt) throw new Error('请填写图片提示词。');
  if (prompt.length > 1500) throw new Error(`图片提示词过长：${prompt.length}/1500。`);
  if (isXunlianRelayUrl(imageBaseUrl)) {
    const sizeByRatio = {
      '1:1': '1024x1024',
      '16:9': '1536x864',
      '9:16': '864x1536',
      '4:3': '1024x768',
      '3:4': '768x1024'
    };
    const data = await openAIImageGeneration({
      baseUrl: imageBaseUrl,
      apiKey,
      model: relayEndpointModel('image', model),
      prompt,
      size: sizeByRatio[String(options.aspectRatio || '16:9')] || '1024x1024',
      timeoutMs: 180000
    });
    const first = Array.isArray(data?.data) ? data.data[0] : data?.data;
    const media = first?.url || first?.b64_json || first?.base64 || data?.url || data?.image_url || data?.image_base64;
    if (!media) throw new Error('图片接口没有返回图片 URL 或图片数据。');
    if (options.storeOnServer === false) {
      return { ...browserLocalAsset(media, `${Date.now()}_${type}.png`, 'image/png'), model };
    }
    const filePath = path.join(IMAGE_DIR, `${Date.now()}_${type}.png`);
    if (/^https?:\/\//.test(media)) await downloadToFile(media, filePath);
    else writeBase64File(media, filePath);
    return { filePath, model, sourceUrl: /^https?:\/\//.test(media) ? media : '' };
  }
  const data = await minimaxJsonRequest({
    baseUrl: imageBaseUrl,
    apiKey,
    pathName: '/image_generation',
    body: { model, prompt, aspect_ratio: String(options.aspectRatio || '16:9'), response_format: 'url' },
    timeoutMs: 180000
  });
  const images = data?.data?.image_urls || data?.data?.images || data?.image_urls || data?.images || [];
  const first = Array.isArray(images) ? images[0] : images;
  const url = typeof first === 'string' ? first : first?.url || first?.image_url;
  const b64 = data?.data?.image_base64 || data?.image_base64 || first?.b64_json || first?.base64;
  if (options.storeOnServer === false) {
    const media = url || b64;
    if (!media) throw new Error('图片接口没有返回图片 URL 或图片数据。');
    return { ...browserLocalAsset(media, `${Date.now()}_${type}.png`, 'image/png'), model };
  }
  const filePath = path.join(IMAGE_DIR, `${Date.now()}_${type}.png`);
  if (url) await downloadToFile(url, filePath);
  else if (b64) writeBase64File(b64, filePath);
  else throw new Error('图片接口没有返回图片 URL 或图片数据。');
  return { filePath, model, sourceUrl: url || '' };
}

async function generateVideoAsset(options = {}) {
  const settings = getMergedSettings(options.settings || {});
  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) throw new Error('请先填写 MiniMax API 密钥。');
  const videoBaseUrl = normalizeMiniMaxBaseUrl(settings.videoApiBaseUrl || settings.apiBaseUrl);
  const model = (settings.videoModel || 'MiniMax-Hailuo-2.3').trim();
  const isFastVideoModel = /MiniMax-Hailuo-2\.3-Fast/i.test(model);
  const prompt = String(options.prompt || '').trim();
  if (!prompt) throw new Error('请填写视频提示词。');
  const firstFrameImage = String(options.imagePath || '').trim() || (isFastVideoModel ? sampleVideoFirstFrameDataUrl() : '');
  if (isXunlianRelayUrl(videoBaseUrl)) {
    const data = await openAIJsonRequest({
      baseUrl: videoBaseUrl,
      apiKey,
      pathName: '/videos/generations',
      featureName: '视频',
      body: {
        model: relayEndpointModel('video', model),
        prompt,
        size: String(options.resolution || '1280x720'),
        duration: Math.max(5, Math.min(10, Number(options.duration) || 5)),
        ...(firstFrameImage ? { first_frame_image: firstFrameImage } : {})
      },
      timeoutMs: 300000
    });
    const media = pickMediaFromJson(data);
    if (!media) throw new Error('视频接口没有返回视频 URL 或视频数据。');
    const filePath = path.join(VIDEO_DIR, `${Date.now()}_video.mp4`);
    if (/^https?:\/\//.test(media)) await downloadToFile(media, filePath);
    else writeBase64File(media, filePath);
    return { filePath, model, sourceUrl: /^https?:\/\//.test(media) ? media : '' };
  }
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
  if (String(options.mode || 'text') === 'image' || isFastVideoModel) {
    const imageDataUrl = firstFrameImage;
    if (!/^data:image\/|^https?:\/\//i.test(imageDataUrl)) throw new Error('图生视频模式需要先选择参考图片。');
    body.first_frame_image = imageDataUrl;
  }
  const baseUrl = videoBaseUrl;
  const createData = await minimaxJsonRequest({ baseUrl, apiKey, pathName: '/video_generation', body, timeoutMs: 120000 });
  const taskId = createData?.task_id || createData?.data?.task_id || createData?.id || createData?.data?.id;
  if (!taskId) throw new Error('视频任务创建成功但没有返回 task_id。');
  let lastData = createData;
  const started = Date.now();
  while (Date.now() - started < 15 * 60 * 1000) {
    await new Promise(resolve => setTimeout(resolve, 8000));
    lastData = await minimaxGetRequest({ baseUrl, apiKey, pathName: '/query/video_generation', query: { task_id: taskId }, timeoutMs: 60000 });
    const status = String(lastData?.status || lastData?.data?.status || lastData?.task_status || lastData?.data?.task_status || '').toLowerCase();
    if (['success', 'succeeded', 'completed', 'complete'].includes(status)) break;
    if (['failed', 'fail', 'error', 'rejected'].includes(status)) throw new Error(lastData?.base_resp?.status_msg || lastData?.error?.message || '视频生成任务失败。');
  }
  const fileId = lastData?.file_id || lastData?.data?.file_id || lastData?.video?.file_id || lastData?.data?.video?.file_id;
  if (!fileId) throw new Error(`视频任务仍未完成或没有返回 file_id。task_id=${taskId}`);
  const retrieve = await minimaxGetRequest({ baseUrl, apiKey, pathName: '/files/retrieve', query: { file_id: fileId }, timeoutMs: 60000 });
  const downloadUrl = retrieve?.file?.download_url || retrieve?.data?.file?.download_url || retrieve?.download_url || retrieve?.data?.download_url;
  if (!downloadUrl) throw new Error('视频文件已生成，但没有返回 download_url。');
  const filePath = path.join(VIDEO_DIR, `${Date.now()}_${safeName(options.title || 'video')}.mp4`);
  await downloadToFile(downloadUrl, filePath);
  return { filePath, model, taskId, fileId, sourceUrl: downloadUrl };
}

async function testVisionModelConnection(candidateSettings = {}) {
  const settings = getMergedSettings(candidateSettings);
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
  const settings = getMergedSettings(candidateSettings);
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

async function testMiniMaxCapability({ settings = {}, capability = '' } = {}) {
  const cap = String(capability || '').trim();
  if (cap === 'text') return generateScript({ topic: 'hello', lineCount: 8, level: 'A1-A2', settings });
  if (cap === 'speech_hd') return testModelConnection(settings, { storeOnServer: false });
  if (cap === 'lyrics') return generateLyrics({ topic: 'colors', style: 'one short children song line', settings }).then(r => ({ success: true, model: r.model }));
  if (cap === 'image_generation') return generateImageAsset({ type: 'model_test_image', aspectRatio: '1:1', prompt: 'simple colorful children education icon, no text', settings, storeOnServer: false });
  if (cap === 'image_understanding') return testVisionModelConnection(settings);
  if (cap === 'web_search') return testSearchModelConnection(settings);
  if (cap === 'music_v26') return generateMusic({ title: 'model_test_music', prompt: 'very short warm children background music, simple, bright, no vocals', instrumental: true, settings, storeOnServer: false });
  if (cap === 'music_cover') return generateMusic({ title: 'model_test_music_cover', prompt: 'short cheerful children song cover, warm family style', lyrics: '[Verse]\nGood morning, hello day\n[Chorus]\nSing and learn along the way', instrumental: false, settings: { ...settings, musicModel: 'music-cover' }, storeOnServer: false });
  if (cap === 'video_fast') return generateVideoAsset({ title: 'model_test_video_fast', prompt: 'Animate this simple first frame into a cute 6 second family English learning intro, child opening a picture book, bright room, gentle camera movement', mode: 'image', imagePath: sampleVideoFirstFrameDataUrl(), duration: 6, resolution: '768P', aspectRatio: '16:9', settings: { ...settings, videoModel: 'MiniMax-Hailuo-2.3-Fast' } });
  if (cap === 'video_standard') return generateVideoAsset({ title: 'model_test_video', prompt: 'A cute 5 second family English learning animation, children reading a picture book, warm light', duration: 5, resolution: '768P', aspectRatio: '16:9', settings });
  throw new Error(`未知能力：${cap}`);
}

function listLocalAssets(dir, extensions) {
  ensureDir(dir);
  return fs.readdirSync(dir)
    .filter(name => extensions.includes(path.extname(name).toLowerCase()))
    .map(name => {
      const filePath = path.join(dir, name);
      const stat = fs.statSync(filePath);
      return { name, path: filePath, size: stat.size, mtimeMs: stat.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function summarizeEpisodeText(text, maxChars = 90) {
  return String(text || '').split('\n').map(line => line.replace(/^\[[^\]]+\]\s*/, '').replace(/^(Mom|Dyson|Dane):\s*/, '').trim()).filter(Boolean).slice(0, 6).join(' ').replace(/\s+/g, ' ').slice(0, maxChars).trim();
}

function listEpisodes() {
  if (!fs.existsSync(OUTPUT_DIR)) return [];
  const episodes = {};
  for (const f of fs.readdirSync(OUTPUT_DIR)) {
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
  Object.values(episodes).forEach(ep => {
    if (!ep.summary && ep.transcript && fs.existsSync(ep.transcript)) ep.summary = summarizeEpisodeText(fs.readFileSync(ep.transcript, 'utf8'));
  });
  return Object.entries(episodes).map(([number, ep]) => ({ number, ...ep })).sort((a, b) => parseInt(b.number) - parseInt(a.number));
}

function getSystemStatus() {
  const pathDirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const find = name => [...pathDirs, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']
    .map(dir => path.join(dir, name))
    .find(fs.existsSync) || '';
  return { ffmpeg: find('ffmpeg'), ffprobe: find('ffprobe'), python: process.env.PYTHON || 'python3' };
}

function generateAudio({ episode, script, voices }) {
  ensureDirs();
  const settings = readSettings();
  if (!settings.apiKey) throw new Error('MiniMax API key is not configured.');
  const status = getSystemStatus();
  if (!status.ffmpeg || !status.ffprobe) throw new Error('ffmpeg and ffprobe are required.');
  const normalizedEpisode = String(episode || '').replace(/\D/g, '').padStart(3, '0');
  const existing = [
    path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_master.mp3`),
    path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_master.wav`),
    path.join(OUTPUT_DIR, `episode_${normalizedEpisode}.srt`),
    path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_transcript.txt`),
    path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_metadata.json`)
  ];
  if (existing.some(fs.existsSync)) throw new Error(`第 ${normalizedEpisode} 集已存在，请使用新的剧集编号。`);
  fs.writeFileSync(path.join(INPUT_DIR, `episode_${normalizedEpisode}_script.txt`), script, 'utf8');
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      MINIMAX_API_KEY: settings.apiKey,
      MINIMAX_BASE_URL: normalizeMiniMaxBaseUrl(settings.apiBaseUrl),
      MINIMAX_GROUP_ID: settings.groupId || '',
      FEC_INPUT_DIR: INPUT_DIR,
      FEC_OUTPUT_DIR: OUTPUT_DIR,
      FEC_SEGMENTS_DIR: SEGMENTS_DIR,
      FEC_MODEL: voices?.model || settings.model || 'speech-2.8-hd',
      FEC_OUTPUT_MP3: voices?.outputs?.mp3,
      FEC_OUTPUT_WAV: voices?.outputs?.wav,
      FEC_OUTPUT_SRT: voices?.outputs?.srt,
      FEC_OUTPUT_TXT: voices?.outputs?.txt,
      FEC_VOICE_MOM: voices?.mom?.voiceId,
      FEC_SPEED_MOM: voices?.mom?.speed,
      FEC_PAUSE_MOM: voices?.mom?.pause,
      FEC_VOICE_DYSON: voices?.dyson?.voiceId,
      FEC_SPEED_DYSON: voices?.dyson?.speed,
      FEC_PAUSE_DYSON: voices?.dyson?.pause,
      FEC_VOICE_DANE: voices?.dane?.voiceId,
      FEC_SPEED_DANE: voices?.dane?.speed,
      FEC_PAUSE_DANE: voices?.dane?.pause
    };
    Object.keys(env).forEach(key => (env[key] === undefined || env[key] === null) && delete env[key]);
    const proc = spawn(process.env.PYTHON || 'python3', [PYTHON_SCRIPT, normalizedEpisode], { env });
    let stderr = '';
    proc.stderr.on('data', data => { stderr += data.toString(); });
    proc.on('close', code => {
      if (code !== 0) return reject(new Error(stderr || `Exit ${code}`));
      resolve({
        success: true,
        files: {
          mp3: voices?.outputs?.mp3 ? path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_master.mp3`) : null,
          wav: voices?.outputs?.wav ? path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_master.wav`) : null,
          srt: voices?.outputs?.srt ? path.join(OUTPUT_DIR, `episode_${normalizedEpisode}.srt`) : null,
          txt: voices?.outputs?.txt ? path.join(OUTPUT_DIR, `episode_${normalizedEpisode}_transcript.txt`) : null
        }
      });
    });
    proc.on('error', reject);
  });
}

function assertAllowed(filePath, dirs = [OUTPUT_DIR, INPUT_DIR, SEGMENTS_DIR, MUSIC_DIR, IMAGE_DIR, VIDEO_DIR, PREVIEW_DIR]) {
  const resolved = path.resolve(filePath);
  if (!dirs.some(dir => resolved === path.resolve(dir) || resolved.startsWith(path.resolve(dir) + path.sep))) {
    throw new Error('拒绝访问应用数据目录之外的文件。');
  }
  return resolved;
}

async function proxyDownload(res, sourceUrl, filename) {
  const url = new URL(String(sourceUrl || ''));
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('只支持下载 http/https 资源。');
  const resp = await fetch(url.toString());
  if (!resp.ok) throw new Error(`下载远程文件失败：HTTP ${resp.status}`);
  const buffer = Buffer.from(await resp.arrayBuffer());
  const safeFilename = safeName(path.basename(filename || url.pathname || 'download'), 'download') || 'download';
  res.writeHead(200, {
    'Content-Type': resp.headers.get('content-type') || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${safeFilename}"`
  });
  res.end(buffer);
}

async function routeApi(req, res, pathname, url) {
  const body = req.method === 'POST' ? await readBody(req) : {};
  const post = fn => Promise.resolve(fn(body)).then(data => ok(res, data)).catch(err => fail(res, err));
  if (pathname === '/api/settings' && req.method === 'GET') return ok(res, publicSettings());
  if (pathname === '/api/settings' && req.method === 'POST') { writeSettings(body); return ok(res, true); }
  if (pathname === '/api/get-output-dir') return ok(res, OUTPUT_DIR);
  if (pathname === '/api/get-input-dir') return ok(res, INPUT_DIR);
  if (pathname === '/api/get-music-dir') return ok(res, MUSIC_DIR);
  if (pathname === '/api/get-image-dir') return ok(res, IMAGE_DIR);
  if (pathname === '/api/get-video-dir') return ok(res, VIDEO_DIR);
  if (pathname === '/api/get-system-status') return ok(res, getSystemStatus());
  if (pathname === '/api/list-episodes') return ok(res, listEpisodes());
  if (pathname === '/api/list-music-assets') return ok(res, listLocalAssets(MUSIC_DIR, ['.mp3', '.wav', '.m4a']));
  if (pathname === '/api/list-image-assets') return ok(res, listLocalAssets(IMAGE_DIR, ['.png', '.jpg', '.jpeg', '.webp']));
  if (pathname === '/api/list-video-assets') return ok(res, listLocalAssets(VIDEO_DIR, ['.mp4', '.mov', '.webm']));
  if (pathname === '/api/version') return ok(res, require('../package.json').version);
  if (pathname === '/api/generate-audio') return post(generateAudio);
  if (pathname === '/api/generate-script') return post(generateScript);
  if (pathname === '/api/generate-lyrics') return post(generateLyrics);
  if (pathname === '/api/generate-music') return post(generateMusic);
  if (pathname === '/api/generate-image-asset') return post(generateImageAsset);
  if (pathname === '/api/generate-video-asset') return post(() => {
    throw new Error('视频生成功能已下线。');
  });
  if (pathname === '/api/test-lyrics-connection') return post(settings => generateLyrics({ topic: 'colors', style: 'one short children song line', settings }).then(r => ({ success: true, model: r.model })));
  if (pathname === '/api/test-music-connection') return post(settings => generateMusic({ title: 'model_test_music', prompt: 'very short warm children background music, simple, bright, no vocals', instrumental: true, settings, storeOnServer: false }));
  if (pathname === '/api/test-image-connection') return post(settings => generateImageAsset({ type: 'model_test_image', aspectRatio: '1:1', prompt: 'simple colorful children education icon, no text', settings, storeOnServer: false }));
  if (pathname === '/api/test-video-connection') return post(() => {
    throw new Error('视频模型测试已下线。');
  });
  if (pathname === '/api/test-text-model-connection') return post(settings => generateScript({ topic: 'hello', lineCount: 8, level: 'A1-A2', settings }));
  if (pathname === '/api/test-model-connection') return post(settings => testModelConnection(settings, { storeOnServer: false }));
  if (pathname === '/api/test-minimax-capability') return post(testMiniMaxCapability);
  if (pathname === '/api/preview-voice') return post(({ settings, options }) => synthesizeVoicePreview(settings || {}, { ...(options || {}), storeOnServer: false }));
  if (pathname === '/api/delete-file') return post(({ path: filePath }) => { fs.unlinkSync(assertAllowed(filePath)); return true; });
  if (pathname === '/api/cleanup-web-episode-temp') return post(({ episode }) => {
    const num = String(episode || '').replace(/\D/g, '').padStart(3, '0');
    [
      path.join(OUTPUT_DIR, `episode_${num}_metadata.json`),
      path.join(INPUT_DIR, `episode_${num}_script.txt`)
    ].forEach(file => fs.existsSync(file) && fs.unlinkSync(assertAllowed(file, [OUTPUT_DIR, INPUT_DIR])));
    return true;
  });
  if (pathname === '/api/delete-episode') return post(({ episode }) => {
    const num = String(episode || '').replace(/\D/g, '').padStart(3, '0');
    [
      path.join(OUTPUT_DIR, `episode_${num}_master.mp3`),
      path.join(OUTPUT_DIR, `episode_${num}_master.wav`),
      path.join(OUTPUT_DIR, `episode_${num}.srt`),
      path.join(OUTPUT_DIR, `episode_${num}_transcript.txt`),
      path.join(OUTPUT_DIR, `episode_${num}_metadata.json`),
      path.join(INPUT_DIR, `episode_${num}_script.txt`)
    ].forEach(file => fs.existsSync(file) && fs.unlinkSync(assertAllowed(file, [OUTPUT_DIR, INPUT_DIR])));
    return true;
  });
  sendJson(res, { ok: false, error: 'API not found' }, 404);
}

function serveFile(req, res, filePath, attachment = false, deleteAfter = false) {
  const ext = path.extname(filePath).toLowerCase();
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8', '.srt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8' };
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    const headers = { 'Content-Type': types[ext] || 'application/octet-stream' };
    if (attachment) headers['Content-Disposition'] = `attachment; filename="${path.basename(filePath)}"`;
    res.writeHead(200, headers);
    res.end(data, () => {
      if (deleteAfter) fs.unlink(filePath, () => {});
    });
  });
}

function serveStatic(req, res, pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.resolve(RENDERER_DIR, '.' + decodeURIComponent(requested));
  if (!filePath.startsWith(path.resolve(RENDERER_DIR) + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
  serveFile(req, res, filePath);
}

async function handler(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/api/file') {
      return serveFile(
        req,
        res,
        assertAllowed(url.searchParams.get('path') || ''),
        url.searchParams.get('download') === '1',
        url.searchParams.get('delete') === '1'
      );
    }
    if (url.pathname === '/api/proxy-download') return proxyDownload(res, url.searchParams.get('url') || '', url.searchParams.get('filename') || '');
    if (url.pathname.startsWith('/api/')) return routeApi(req, res, url.pathname, url);
    return serveStatic(req, res, url.pathname);
  } catch (err) {
    fail(res, err);
  }
}

ensureDirs();
http.createServer(handler).listen(PORT, '0.0.0.0', () => {
  console.log(`Family English Studio web server: http://0.0.0.0:${PORT}`);
  console.log(`Data directory: ${DATA_DIR}`);
});
