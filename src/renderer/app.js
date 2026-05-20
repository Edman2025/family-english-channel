// ─── State ──────────────────────────────────────────────────────
let currentEpisode = null;
let currentOutputFiles = {};
let allEpisodes = [];
let currentMusicFile = null;
let currentImageFile = null;
let currentVideoFile = null;
let currentCopyFile = null;
let currentTranscriptFile = null;
let currentVoxCpmFile = null;
let currentCustomVoices = [];
let currentRoleSelections = ['Mom', 'Dyson', 'Dane'];
const voicePreviewPlayer = new Audio();

const VOICE_OPTIONS = [
  ['English_CalmWoman', 'English_CalmWoman · calm female'],
  ['English_Graceful_Lady', 'English_Graceful_Lady · graceful female'],
  ['English_Whispering_girl', 'English_Whispering_girl · soft female'],
  ['English_Compelling_Lady1', 'English_Compelling_Lady1 · expressive female'],
  ['English_RadiantGirl', 'English_RadiantGirl · bright girl'],
  ['English_PlayfulGirl', 'English_PlayfulGirl · playful girl'],
  ['English_SereneWoman', 'English_SereneWoman · serene female'],
  ['English_MaturePartner', 'English_MaturePartner · mature female'],
  ['English_UpsetGirl', 'English_UpsetGirl · emotional girl'],
  ['English_Serious_Man', 'English_Serious_Man · serious male'],
  ['English_Trustworth_Man', 'English_Trustworth_Man · trustworthy male'],
  ['English_ReservedYoungMan', 'English_ReservedYoungMan · young male'],
  ['English_Deep-VoicedGentleman', 'English_Deep-VoicedGentleman · deep male'],
  ['English_ManWithDeepVoice', 'English_ManWithDeepVoice · deep voice'],
  ['English_Magnetic_voiced_man', 'English_Magnetic_voiced_man · magnetic male'],
  ['English_Aussie_Bloke', 'English_Aussie_Bloke · Aussie male'],
  ['English_WiseScholar', 'English_WiseScholar · wise scholar'],
  ['English_expressive_narrator', 'English_expressive_narrator · narrator'],
  ['clever_boy', 'clever_boy · boy'],
  ['cute_boy', 'cute_boy · toddler boy'],
  ['lovely_girl', 'lovely_girl · girl'],
  ['Sweet_Girl', 'Sweet_Girl · sweet girl']
];

const FALLBACK_LOCAL_VOICES = [
  ['voxcpm_local_edman', 'VoxCPM 本地复刻 · Edman']
];

const ROLE_CATALOG = [
  { id: 'Mom', label: '妈妈 Mom', icon: '👩', profile: 'warm, clear, patient parent voice', voiceId: 'English_CalmWoman', speed: 0.93, pause: 300 },
  { id: 'Dad', label: '爸爸 Dad', icon: '👨', profile: 'warm, steady father voice', voiceId: 'English_Trustworth_Man', speed: 0.95, pause: 300 },
  { id: 'Dyson', label: '男孩 Dyson', icon: '👦', profile: 'curious, confident 10-year-old boy', voiceId: 'clever_boy', speed: 0.96, pause: 280 },
  { id: 'Dane', label: '幼儿 Dane', icon: '👶', profile: 'cute 3-year-old toddler, short simple lines', voiceId: 'cute_boy', speed: 0.86, pause: 350 },
  { id: 'Girl', label: '女孩 Girl', icon: '👧', profile: 'bright young girl, lively and clear', voiceId: 'Sweet_Girl', speed: 0.96, pause: 280 },
  { id: 'Teacher', label: '老师 Teacher', icon: '👩‍🏫', profile: 'clear, encouraging teacher', voiceId: 'English_Graceful_Lady', speed: 0.92, pause: 320 },
  { id: 'Narrator', label: '旁白 Narrator', icon: '🎙️', profile: 'calm narrator, clean and expressive', voiceId: 'English_expressive_narrator', speed: 0.9, pause: 340 },
  { id: 'Host', label: '主持人 Host', icon: '🎧', profile: 'friendly energetic host', voiceId: 'English_RadiantGirl', speed: 1.0, pause: 250 },
  { id: 'Grandma', label: '奶奶 Grandma', icon: '👵', profile: 'gentle elder female voice', voiceId: 'English_MaturePartner', speed: 0.88, pause: 360 },
  { id: 'Grandpa', label: '爷爷 Grandpa', icon: '👴', profile: 'kind elder male voice', voiceId: 'English_WiseScholar', speed: 0.88, pause: 360 },
  { id: 'Friend', label: '朋友 Friend', icon: '🙂', profile: 'natural friendly peer', voiceId: 'English_PlayfulGirl', speed: 0.98, pause: 260 },
  { id: 'Student', label: '学生 Student', icon: '🎒', profile: 'curious student, simple responses', voiceId: 'lovely_girl', speed: 0.96, pause: 280 },
  { id: 'Coach', label: '教练 Coach', icon: '🏃', profile: 'positive energetic coach', voiceId: 'English_Serious_Man', speed: 0.98, pause: 260 },
  { id: 'Doctor', label: '医生 Doctor', icon: '🩺', profile: 'calm professional doctor', voiceId: 'English_Serious_Man', speed: 0.9, pause: 320 },
  { id: 'Patient', label: '病人 Patient', icon: '🤒', profile: 'soft patient voice', voiceId: 'English_Whispering_girl', speed: 0.88, pause: 330 },
  { id: 'Clerk', label: '店员 Clerk', icon: '🛒', profile: 'polite shop clerk', voiceId: 'English_Graceful_Lady', speed: 0.96, pause: 260 },
  { id: 'Customer', label: '顾客 Customer', icon: '🧑', profile: 'natural everyday customer', voiceId: 'English_CalmWoman', speed: 0.96, pause: 260 },
  { id: 'Reporter', label: '记者 Reporter', icon: '📰', profile: 'clear reporter style', voiceId: 'English_expressive_narrator', speed: 1.0, pause: 240 },
  { id: 'Guest', label: '嘉宾 Guest', icon: '🎤', profile: 'relaxed guest speaker', voiceId: 'English_Aussie_Bloke', speed: 0.95, pause: 300 },
  { id: 'Robot', label: '机器人 Robot', icon: '🤖', profile: 'precise friendly robot', voiceId: 'English_Magnetic_voiced_man', speed: 0.92, pause: 280 }
];
const ROLE_BY_ID = Object.fromEntries(ROLE_CATALOG.map(role => [role.id, role]));
const SCRIPT_ROLE_LABELS = Object.fromEntries(ROLE_CATALOG.map(role => [role.id, role.label]));
const SCRIPT_ROLE_ORDER = ROLE_CATALOG.map(role => role.id);

function normalizeCustomVoices(customVoices = []) {
  return customVoices
    .map(item => typeof item === 'string' ? { voiceId: item, label: `${item} · cloned voice` } : item)
    .filter(item => item?.voiceId);
}

function populateVoiceSelects(customVoices = []) {
  const custom = normalizeCustomVoices(customVoices);
  const merged = [
    ...VOICE_OPTIONS,
    ...FALLBACK_LOCAL_VOICES,
    ...custom.map(item => [item.voiceId, item.label || `${item.voiceId} · cloned voice`])
  ].filter(([value], index, arr) => arr.findIndex(([candidate]) => candidate === value) === index);
  const selectIds = ['set-voice-mom', 'set-voice-dyson', 'set-voice-dane'];
  const dynamicSelects = [...document.querySelectorAll('[data-voice-select]')].map(select => select.id).filter(Boolean);
  [...selectIds, ...dynamicSelects].forEach(id => {
    const select = document.getElementById(id);
    if (!select) return;
    const current = select.value;
    select.replaceChildren();
    merged.forEach(([value, label], index) => {
      if (index === VOICE_OPTIONS.length && (custom.length || FALLBACK_LOCAL_VOICES.length)) {
        const group = document.createElement('option');
        group.disabled = true;
        group.textContent = '── 本地复刻音色 ──';
        select.appendChild(group);
      }
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    });
    if (current && [...select.options].some(option => option.value === current)) select.value = current;
  });
}

function formatDuration(seconds) {
  const value = Math.max(0, Math.round(Number(seconds) || 0));
  const minutes = Math.floor(value / 60);
  const rest = value % 60;
  if (minutes <= 0) return `${rest}秒`;
  return `${minutes}分${String(rest).padStart(2, '0')}秒`;
}

function normalizeMusicModel(model) {
  return String(model || '').trim() === 'music-2.5' ? 'music-2.6' : (String(model || '').trim() || 'music-2.6');
}

function setText(id, text) {
  document.getElementById(id).textContent = text;
}

function fileUrl(filePath) {
  if (!filePath) return '';
  if (/^(https?:|data:|blob:|\/api\/file)/.test(filePath)) return filePath;
  if (window.electronAPI?.fileUrl) return window.electronAPI.fileUrl(filePath);
  return 'file://' + filePath;
}

async function readTextFile(filePath) {
  const resp = await fetch(fileUrl(filePath));
  return resp.text();
}

// ─── Page Navigation ───────────────────────────────────────────
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + name).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n => {
    n.classList.toggle('active', n.dataset.page === name);
  });
  if (name === 'home') loadHomeData();
  if (name === 'episodes') loadEpisodes();
  if (name === 'music') loadMusicAssets();
  if (name === 'visuals') loadImageAssets();
  if (name === 'settings') loadSettings();
}

// ─── Home ───────────────────────────────────────────────────────
async function loadHomeData() {
  try {
    const episodes = await window.electronAPI.listEpisodes();
    document.getElementById('stat-episodes').textContent = episodes.length;
    document.getElementById('stat-scripts').textContent = episodes.length;

    const recentList = document.getElementById('recent-list');
    recentList.replaceChildren();
    const recent = episodes.slice(0, 3);
    if (!recent.length) {
      const empty = document.createElement('div');
      empty.className = 'text-sm text-muted';
      empty.textContent = '还没有剧集，生成你的第一集吧！';
      recentList.appendChild(empty);
    } else {
      recent.forEach(ep => recentList.appendChild(createEpisodeSummary(ep)));
    }

    const totalSeconds = episodes.reduce((sum, ep) => sum + (Number(ep.duration) || 0), 0);
    document.getElementById('stat-duration').textContent = formatDuration(totalSeconds);
  } catch (e) {
    console.error(e);
  }
}

function createEpisodeSummary(ep) {
  const row = document.createElement('div');
  row.className = 'flex items-center justify-between p-3 bg-gray-50 rounded-xl';
  const left = document.createElement('div');
  left.className = 'flex items-center gap-3';
  const icon = document.createElement('span');
  icon.textContent = '🎙️';
  const copy = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'font-medium text-sm';
  title.textContent = `第 ${ep.number} 集`;
  const meta = document.createElement('div');
  meta.className = 'text-xs text-muted';
  meta.textContent = ep.lineCount ? `${ep.lineCount} 句 · ${ep.model || '音频'}` : 'Mom · Dyson · Dane';
  copy.append(title, meta);
  left.append(icon, copy);
  const duration = document.createElement('div');
  duration.className = 'text-xs text-muted';
  duration.textContent = ep.duration ? formatDuration(ep.duration) : '未知时长';
  row.append(left, duration);
  return row;
}

// ─── Generator ──────────────────────────────────────────────────
function nextEpisodeNumber(episodes) {
  const used = new Set((episodes || []).map(ep => String(ep.number).padStart(3, '0')));
  let n = 1;
  while (used.has(String(n).padStart(3, '0'))) n += 1;
  return String(n).padStart(3, '0');
}

async function setNextEpisodeNumber() {
  const episodes = await window.electronAPI.listEpisodes();
  const next = nextEpisodeNumber(episodes);
  document.getElementById('gen-episode-num').value = next;
  return next;
}

async function ensureAvailableEpisodeNumber() {
  const episodes = await window.electronAPI.listEpisodes();
  const used = new Set(episodes.map(ep => String(ep.number).padStart(3, '0')));
  const current = document.getElementById('gen-episode-num').value.padStart(3, '0');
  if (!used.has(current)) return current;
  const next = nextEpisodeNumber(episodes);
  document.getElementById('gen-episode-num').value = next;
  return next;
}

async function resetGenerator() {
  await setNextEpisodeNumber();
  document.getElementById('gen-script').value = '';
  document.getElementById('gen-progress').classList.add('hidden');
  document.getElementById('gen-success').classList.add('hidden');
  document.getElementById('btn-generate').disabled = false;
  document.getElementById('script-preview').textContent = '';
  document.getElementById('ai-script-status').textContent = '';
}

function loadTemplate() {
  const { mode, language, speakers, lineCount } = getScriptGenerationOptions();
  if (mode === 'monologue') {
    const speaker = speakers[0] || 'Mom';
    const intro = language.toLowerCase().includes('chinese')
      ? `${speaker}: 大家好，欢迎来到亲子英语工坊。今天我想和你聊一个温暖的小主题。`
      : `${speaker}: Hello everyone, welcome to Family English Studio. Today I want to share a warm little story with you.`;
    const body = language.toLowerCase().includes('chinese')
      ? `${speaker}: 我会用简单清楚的话，一句一句讲给你听。`
      : `${speaker}: I will speak clearly and keep every sentence easy to follow.`;
    document.getElementById('gen-script').value = [intro, body].concat(
      Array.from({ length: Math.max(2, Math.min(lineCount, 8)) - 2 }, (_, i) =>
        language.toLowerCase().includes('chinese')
          ? `${speaker}: 这是第 ${i + 1} 个适合练习表达的小句子。`
          : `${speaker}: This is practice sentence ${i + 1} for a simple spoken episode.`
      )
    ).join('\n');
  } else {
    document.getElementById('gen-script').value = `Mom: Hello everyone, welcome to Family English Studio!
Dyson: Hi! I'm Dyson, I'm 10 years old.
Dane: Hi! I am Dane!
Mom: Today we are sitting on the sofa.
Dyson: We have microphones today.
Dane: I talk!
Mom: Great! Let's say hello to our friends.
Dyson: Hello friends! How are you?
Dane: I am good! Ha ha!
Mom: Wonderful! See you next time.
Dyson: Bye bye!
Dane: Bye!`;
  }
  parseScript();
}

function clearScript() {
  document.getElementById('gen-script').value = '';
  document.getElementById('script-preview').textContent = '';
  document.getElementById('ai-script-status').textContent = '';
}

async function generateScriptWithAI() {
  const button = document.getElementById('btn-ai-script');
  const status = document.getElementById('ai-script-status');
  const episode = document.getElementById('gen-episode-num').value.padStart(3, '0');
  const scriptOptions = getScriptGenerationOptions();

  const settings = await window.electronAPI.getSettings();
  if (!settings.hasApiKey) {
    alert('请先在"设置"页面填写 MiniMax API 密钥。');
    showPage('settings');
    return;
  }

  if (!window.electronAPI?.generateScript) {
    status.className = 'text-xs text-error';
    status.textContent = '请在 Electron 应用窗口中生成剧本。';
    return;
  }

  button.disabled = true;
  status.className = 'text-xs text-muted';
  status.textContent = 'MiniMax-M2.7 正在生成...';
  try {
    const result = await window.electronAPI.generateScript({
      episode,
      ...scriptOptions
    });
    document.getElementById('gen-script').value = result.script;
    status.className = 'text-xs text-success';
    status.textContent = `已生成：${result.model}`;
    parseScript();
  } catch (err) {
    status.className = 'text-xs text-error';
    status.textContent = '生成失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

function getScriptGenerationOptions() {
  const languageSelect = document.getElementById('ai-script-language');
  const customLanguage = document.getElementById('ai-script-language-custom')?.value.trim();
  const selectedLanguage = languageSelect?.value || 'English';
  const language = selectedLanguage === 'custom'
    ? (customLanguage || 'English')
    : selectedLanguage;
  const mode = document.getElementById('ai-script-mode')?.value || 'dialogue';
  const activeRoles = getActiveRoleDefs();
  const speakers = activeRoles.map(role => role.id);
  const primary = speakers[0] || 'Mom';
  return {
    topic: document.getElementById('ai-script-topic')?.value.trim() || '',
    language,
    mode,
    speakerCount: speakers.length,
    primarySpeaker: primary,
    speakers,
    roleProfiles: Object.fromEntries(activeRoles.map(role => [role.id, role.profile])),
    level: document.getElementById('ai-script-level')?.value || 'preschool / very simple',
    lineCount: Number(document.getElementById('ai-script-lines')?.value) || 18
  };
}

function updateScriptOptionUI() {
  const languageSelect = document.getElementById('ai-script-language');
  const customInput = document.getElementById('ai-script-language-custom');
  if (customInput) {
    customInput.classList.toggle('hidden', languageSelect?.value !== 'custom');
  }
  const mode = document.getElementById('ai-script-mode')?.value || 'dialogue';
  const countSelect = document.getElementById('ai-script-speaker-count');
  if (countSelect) {
    countSelect.disabled = mode === 'monologue';
    if (mode === 'monologue') countSelect.value = '1';
  }
  renderRoleSelectors();
  renderVoiceConfigCards();
  parseScript();
}

function getRoleSelectCount() {
  const mode = document.getElementById('ai-script-mode')?.value || 'dialogue';
  if (mode === 'monologue') return 1;
  return Math.max(1, Math.min(6, Number(document.getElementById('ai-script-speaker-count')?.value || 3)));
}

function renderRoleSelectors() {
  const container = document.getElementById('ai-script-role-list');
  if (!container) return;
  const count = getRoleSelectCount();
  const previous = [...container.querySelectorAll('[data-role-slot]')].map(select => select.value).filter(Boolean);
  const defaults = [...previous, ...currentRoleSelections, ...SCRIPT_ROLE_ORDER]
    .filter((role, index, arr) => ROLE_BY_ID[role] && arr.indexOf(role) === index)
    .slice(0, count);
  while (defaults.length < count) {
    const next = SCRIPT_ROLE_ORDER.find(role => !defaults.includes(role));
    if (!next) break;
    defaults.push(next);
  }
  currentRoleSelections = defaults;
  container.replaceChildren();
  defaults.forEach((selectedRole, index) => {
    const wrapper = document.createElement('div');
    const label = document.createElement('label');
    label.className = 'block text-xs text-muted mb-1';
    label.textContent = index === 0 ? '主讲 / 角色 1' : `角色 ${index + 1}`;
    const select = document.createElement('select');
    select.className = 'w-full p-3 text-sm bg-white';
    select.dataset.roleSlot = String(index);
    ROLE_CATALOG.forEach(role => {
      const option = document.createElement('option');
      option.value = role.id;
      option.textContent = `${role.icon} ${role.label}`;
      option.disabled = defaults.includes(role.id) && role.id !== selectedRole;
      select.appendChild(option);
    });
    select.value = selectedRole;
    select.addEventListener('change', () => {
      currentRoleSelections[index] = select.value;
      currentRoleSelections = currentRoleSelections.filter((role, i, arr) => ROLE_BY_ID[role] && arr.indexOf(role) === i);
      updateScriptOptionUI();
    });
    wrapper.append(label, select);
    container.appendChild(wrapper);
  });
}

function getActiveRoleDefs() {
  const count = getRoleSelectCount();
  return currentRoleSelections
    .filter((role, index, arr) => ROLE_BY_ID[role] && arr.indexOf(role) === index)
    .slice(0, count)
    .map(role => ROLE_BY_ID[role]);
}

function renderVoiceConfigCards() {
  const container = document.getElementById('voice-config-grid');
  if (!container) return;
  const activeRoles = getActiveRoleDefs();
  container.replaceChildren();
  activeRoles.forEach(role => {
    const card = document.createElement('div');
    card.className = 'voice-card bg-gray-50 rounded-xl p-4 border border-gray-200';
    card.innerHTML = `
      <div class="flex items-center gap-2 mb-3">
        <span class="text-xl">${role.icon}</span>
        <span class="font-semibold">${role.label}</span>
      </div>
      <select id="voice-${role.id}" class="w-full p-2 text-sm mb-2 bg-white" data-voice-select data-voice-role="${role.id}"></select>
      <button class="text-xs btn-secondary text-white px-3 py-1 rounded-lg mb-2" data-preview-role="${role.id}" data-preview-select="voice-${role.id}">试听</button>
      <div class="space-y-2">
        <div class="flex items-center justify-between text-xs">
          <span class="text-muted">语速</span>
          <span id="speed-${role.id}-val" class="font-mono">${role.speed}x</span>
        </div>
        <input id="speed-${role.id}" type="range" min="0.5" max="1.5" step="0.01" value="${role.speed}" class="w-full" data-speed-role="${role.id}" />
        <div class="flex items-center justify-between text-xs">
          <span class="text-muted">停顿</span>
          <span id="pause-${role.id}-val" class="font-mono">${role.pause}ms</span>
        </div>
        <input id="pause-${role.id}" type="range" min="0" max="1000" step="10" value="${role.pause}" class="w-full" data-pause-role="${role.id}" />
      </div>
    `;
    container.appendChild(card);
    const voiceSelect = card.querySelector('[data-voice-select]');
    populateSingleVoiceSelect(voiceSelect, role.voiceId);
    card.querySelector('[data-preview-role]').addEventListener('click', button => {
      const target = button.currentTarget;
      previewVoice(target.dataset.previewRole, target.dataset.previewSelect, target);
    });
    card.querySelector('[data-speed-role]').addEventListener('input', input => updatePreview(input.currentTarget.dataset.speedRole));
    card.querySelector('[data-pause-role]').addEventListener('input', input => updatePreview(input.currentTarget.dataset.pauseRole));
  });
}

function populateSingleVoiceSelect(select, preferredValue) {
  if (!select) return;
  const custom = normalizeCustomVoices(currentCustomVoices);
  const merged = [
    ...VOICE_OPTIONS,
    ...FALLBACK_LOCAL_VOICES,
    ...custom.map(item => [item.voiceId, item.label || `${item.voiceId} · cloned voice`])
  ].filter(([value], index, arr) => arr.findIndex(([candidate]) => candidate === value) === index);
  const current = select.value || preferredValue;
  select.replaceChildren();
  merged.forEach(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  });
  if (current && [...select.options].some(option => option.value === current)) select.value = current;
}

function updatePreview(role) {
  const speed = document.getElementById(`speed-${role}`)?.value;
  const pause = document.getElementById(`pause-${role}`)?.value;
  const speedVal = document.getElementById(`speed-${role}-val`);
  const pauseVal = document.getElementById(`pause-${role}-val`);
  if (speedVal && speed) speedVal.textContent = speed + 'x';
  if (pauseVal && pause) pauseVal.textContent = pause + 'ms';
}

function getActiveRoleConfigs() {
  return getActiveRoleDefs().map(role => ({
    role: role.id,
    label: role.label,
    profile: role.profile,
    voiceId: document.getElementById(`voice-${role.id}`)?.value || role.voiceId,
    speed: document.getElementById(`speed-${role.id}`)?.value || role.speed,
    pause: document.getElementById(`pause-${role.id}`)?.value || role.pause,
    fallbackVoiceIds: [role.voiceId].filter(Boolean)
  }));
}

function getVoicePreviewStatus(button, selectId) {
  const preferredId = String(selectId || '').startsWith('set-')
    ? 'voice-preview-status'
    : 'generator-voice-preview-status';
  return document.getElementById(preferredId)
    || button?.closest('.voice-card')?.querySelector('[data-role-preview-status]')
    || document.getElementById('voice-preview-status')
    || document.getElementById('generator-voice-preview-status');
}

async function previewVoice(role, selectId, button) {
  const status = getVoicePreviewStatus(button, selectId);
  const voiceId = document.getElementById(selectId)?.value;
  if (!voiceId) {
    if (status) {
      status.className = 'text-xs text-error';
      status.textContent = '试听失败：没有选中音色';
    }
    return;
  }
  button.disabled = true;
  if (status) {
    status.className = 'text-xs text-muted';
    status.textContent = voiceId.startsWith('voxcpm_')
      ? `正在用本地 VoxCPM 生成试听：${voiceId}，首次可能需要十几秒...`
      : `正在生成试听：${voiceId}...`;
  }
  try {
    const settings = collectSettingsForm();
    settings.voices[role] = settings.voices[role] || {};
    settings.voices[role].voiceId = voiceId;
    const result = await window.electronAPI.previewVoice(settings, {
      role,
      voiceId,
      speed: document.getElementById(`speed-${role}`)?.value || settings.voices[role].speed,
      text: role === 'dane'
        ? 'Hi, I am Dane. I like English songs.'
        : 'Hello, welcome to Family English Studio. This is my voice preview.'
    });
      voicePreviewPlayer.src = fileUrl(result.filePath);
    await voicePreviewPlayer.play();
    if (status) {
      status.className = 'text-xs text-success';
      status.textContent = `正在播放：${result.voiceId}${result.localMode ? '（本地音色）' : ''}`;
    }
  } catch (err) {
    if (status) {
      status.className = 'text-xs text-error';
      status.textContent = '试听失败：' + err.message;
    } else {
      alert('试听失败：' + err.message);
    }
  } finally {
    button.disabled = false;
  }
}

async function selectCopywritingMedia() {
  const filePath = await window.electronAPI.selectCopywritingMedia();
  if (filePath) {
    document.getElementById('copy-media-file').value = filePath;
    document.getElementById('copy-media-url').value = '';
  }
}

function resetCopywritingForm() {
  currentCopyFile = null;
  currentTranscriptFile = null;
  document.getElementById('copy-media-file').value = '';
  document.getElementById('copy-media-url').value = '';
  document.getElementById('copy-language').value = 'auto';
  document.getElementById('copy-style').value = 'transcript';
  document.getElementById('copy-output').value = '';
  document.getElementById('copy-result').classList.add('hidden');
  const status = document.getElementById('copy-status');
  status.className = 'text-xs text-muted';
  status.textContent = '首次使用会加载本地转写模型，可能稍慢。';
  const button = document.getElementById('btn-extract-copywriting');
  if (button) button.disabled = false;
}

async function extractCopywriting() {
  const button = document.getElementById('btn-extract-copywriting');
  const status = document.getElementById('copy-status');
  const filePath = document.getElementById('copy-media-file').value;
  const sourceUrl = document.getElementById('copy-media-url').value;
  if (!filePath && !sourceUrl) {
    status.className = 'text-xs text-error';
    status.textContent = '请先选择音频/视频文件，或填写可下载的视频链接。';
    return;
  }
  button.disabled = true;
  status.className = 'text-xs text-warning';
  status.textContent = filePath
    ? '正在转写本地音视频，较长文件可能需要几分钟...'
    : '正在下载视频并转写，较长文件可能需要几分钟...';
  try {
    const result = await window.electronAPI.extractCopywriting({
      filePath,
      sourceUrl,
      language: document.getElementById('copy-language').value,
      style: document.getElementById('copy-style').value
    });
    currentCopyFile = result.copyPath;
    currentTranscriptFile = result.transcriptPath;
    document.getElementById('copy-output').value = result.copy || result.transcript || '';
    document.getElementById('copy-result').classList.remove('hidden');
    status.className = 'text-xs text-success';
    status.textContent = `提取完成：${result.language || 'auto'} · ${formatDuration(result.duration || 0)}`;
  } catch (err) {
    status.className = 'text-xs text-error';
    status.textContent = '提取失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

async function selectVoxCpmReference() {
  const filePath = await window.electronAPI.selectVoiceCloneAudio();
  if (filePath) document.getElementById('voxcpm-reference-file').value = filePath;
}

function resetVoxCpmForm() {
  currentVoxCpmFile = null;
  document.getElementById('voxcpm-reference-file').value = '';
  document.getElementById('voxcpm-voice-id').value = 'edman_voice';
  document.getElementById('voxcpm-device').value = 'auto';
  document.getElementById('voxcpm-prompt-text').value = '';
  document.getElementById('voxcpm-preview-text').value = 'Hello, this is my cloned voice for Family English Studio. Today we are learning English together.';
  document.getElementById('voxcpm-cfg').value = '2.0';
  document.getElementById('voxcpm-steps').value = '10';
  document.getElementById('voxcpm-denoise').checked = false;
  document.getElementById('voxcpm-no-optimize').checked = false;
  document.getElementById('voxcpm-result').classList.add('hidden');
  const status = document.getElementById('voxcpm-status');
  status.className = 'text-xs text-muted';
  status.textContent = '首次使用会下载 VoxCPM2 权重，可能需要较长时间和较大磁盘空间。';
}

async function generateVoxCpmVoice() {
  const button = document.getElementById('btn-generate-voxcpm');
  const status = document.getElementById('voxcpm-status');
  const filePath = document.getElementById('voxcpm-reference-file').value;
  if (!filePath) {
    status.className = 'text-xs text-error';
    status.textContent = '请先选择参考音频或视频。';
    return;
  }
  const promptText = document.getElementById('voxcpm-prompt-text').value.trim();
  if (!promptText) {
    status.className = 'text-xs text-error';
    status.textContent = '请填写参考音频逐字稿，也就是参考音频里实际说的话。当前 VoxCPM 版本必须同时提供参考音频和逐字稿。';
    return;
  }
  if (!window.electronAPI?.generateVoxCpmVoice) {
    status.className = 'text-xs text-error';
    status.textContent = '当前运行环境不支持 VoxCPM2 本地复刻。';
    return;
  }
  button.disabled = true;
  status.className = 'text-xs text-warning';
  status.textContent = '正在调用 VoxCPM2，本机首次运行会下载模型，可能需要较长时间...';
  try {
    const result = await window.electronAPI.generateVoxCpmVoice(collectSettingsForm(), {
      filePath,
      text: document.getElementById('voxcpm-preview-text').value,
      promptText,
      voiceId: document.getElementById('voxcpm-voice-id').value,
      name: document.getElementById('voxcpm-voice-id').value || 'voice_clone'
    });
    currentVoxCpmFile = result.filePath;
    if (result.customVoice) {
      currentCustomVoices = normalizeCustomVoices([...currentCustomVoices, result.customVoice]);
      populateVoiceSelects(currentCustomVoices);
    }
    const player = document.getElementById('voxcpm-player');
    player.src = fileUrl(result.filePath);
    player.load();
    document.getElementById('voxcpm-result').classList.remove('hidden');
    document.getElementById('voxcpm-result-meta').textContent = `${result.modelId || 'openbmb/VoxCPM-0.5B'} · ${result.device || 'auto'} · ${result.sourceType || 'audio'} · 已加入生成器音色列表：${result.voiceId || ''}`;
    status.className = 'text-xs text-success';
    status.textContent = 'VoxCPM2 试听已生成。';
  } catch (err) {
    status.className = 'text-xs text-error';
    status.textContent = '生成失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

function parseScript() {
  const text = document.getElementById('gen-script').value;
  const lines = text.split('\n').filter(l => l.trim());
  const chars = {};
  const allowed = getScriptGenerationOptions().speakers;
  const rolePattern = new RegExp(`^(${allowed.join('|')}):`);
  lines.forEach(l => {
    const m = l.match(rolePattern);
    if (m) chars[m[1]] = (chars[m[1]] || 0) + 1;
  });
  if (Object.keys(chars).length) {
    const parts = Object.entries(chars).map(([c, n]) => `${SCRIPT_ROLE_LABELS[c] || c}: ${n} 句`).join('，');
    document.getElementById('script-preview').textContent = `✓ ${lines.length} 行 · ${parts}`;
  } else {
    document.getElementById('script-preview').textContent = allowed.length
      ? `可用角色：${allowed.map(role => SCRIPT_ROLE_LABELS[role] || role).join('，')}`
      : '';
  }
}

async function startGeneration() {
  const script = document.getElementById('gen-script').value.trim();
  if (!script) { alert('请先输入剧本内容。'); return; }

  const settings = await window.electronAPI.getSettings();
  if (!settings.hasApiKey) {
    alert('请先在"设置"页面填写 MiniMax API 密钥。');
    showPage('settings');
    return;
  }

  const status = await window.electronAPI.getSystemStatus();
  if (!status.ffmpeg || !status.ffprobe) {
    alert('生成音频需要先安装 ffmpeg 和 ffprobe。');
    showPage('settings');
    return;
  }

  const outputs = {
    mp3: document.getElementById('out-mp3').checked,
    wav: document.getElementById('out-wav').checked,
    srt: document.getElementById('out-srt').checked,
    txt: document.getElementById('out-txt').checked
  };
  if (!Object.values(outputs).some(Boolean)) {
    alert('请至少选择一种输出格式。');
    return;
  }

  const originalEpisode = document.getElementById('gen-episode-num').value.padStart(3, '0');
  const episode = await ensureAvailableEpisodeNumber();
  if (episode !== originalEpisode) {
    alert(`第 ${originalEpisode} 集已存在，已自动改为第 ${episode} 集，避免覆盖。`);
  }
  const voices = {
    groupId: settings.groupId,
    model: settings.model || 'speech-2.8-hd',
    outputs,
    roles: getActiveRoleConfigs()
  };

  document.getElementById('btn-generate').disabled = true;
  document.getElementById('gen-progress').classList.remove('hidden');
  document.getElementById('gen-success').classList.add('hidden');
  document.getElementById('gen-status-text').textContent = `正在生成第 ${episode} 集...`;
  document.getElementById('gen-percent').textContent = '0%';
  document.getElementById('gen-progress-bar').style.width = '0%';
  document.getElementById('gen-lines').innerHTML = '';
  currentEpisode = episode;

  window.electronAPI.onProgress(({ percent, line }) => {
    // Parse "Progress: 3/20 (15%)" format
    const match = line.match(/Progress: (\d+)\/(\d+) \((\d+)%\)/);
    if (match) {
      document.getElementById('gen-percent').textContent = match[3] + '%';
      document.getElementById('gen-progress-bar').style.width = match[3] + '%';
      document.getElementById('gen-status-text').textContent = `正在生成第 ${match[1]}/${match[2]} 句...`;
    }
    if (line) {
      const el = document.createElement('div');
      el.className = 'text-xs font-mono text-muted';
      el.textContent = line;
      const container = document.getElementById('gen-lines');
      container.appendChild(el);
      container.scrollTop = 99999;
    }
  });

  try {
    const result = await window.electronAPI.generateAudio(episode, script, voices);
    const outputDir = await window.electronAPI.getOutputDir();
    currentOutputFiles = result?.files || {
      mp3: outputs.mp3 ? `${outputDir}/episode_${episode}_master.mp3` : null,
      wav: outputs.wav ? `${outputDir}/episode_${episode}_master.wav` : null,
      srt: outputs.srt ? `${outputDir}/episode_${episode}.srt` : null,
      txt: outputs.txt ? `${outputDir}/episode_${episode}_transcript.txt` : null
    };

    document.getElementById('gen-progress').classList.add('hidden');
    document.getElementById('gen-success').classList.remove('hidden');
    document.getElementById('success-ep').textContent = episode;

    const audioPlayer = document.getElementById('audio-player');
    const audioSource = document.getElementById('audio-source');
    if (currentOutputFiles.mp3) {
      audioSource.src = fileUrl(currentOutputFiles.mp3);
      audioPlayer.load();
      document.getElementById('audio-player-container').classList.remove('hidden');
    } else {
      audioSource.src = '';
      audioPlayer.load();
      document.getElementById('audio-player-container').classList.add('hidden');
    }
    document.getElementById('btn-dl-mp3').classList.toggle('hidden', !currentOutputFiles.mp3);
    document.getElementById('btn-dl-wav').classList.toggle('hidden', !currentOutputFiles.wav);
    document.getElementById('btn-dl-srt').classList.toggle('hidden', !currentOutputFiles.srt);
    document.getElementById('btn-dl-txt').classList.toggle('hidden', !currentOutputFiles.txt);

    try {
      if (currentOutputFiles.txt) {
        const text = await readTextFile(currentOutputFiles.txt);
        document.getElementById('transcript-preview').textContent = text.slice(0, 500) + (text.length > 500 ? '...' : '');
      } else {
        document.getElementById('transcript-preview').textContent = '未生成文本 transcript。';
      }
    } catch(e) {}
    if (window.electronAPI?.isWeb && window.electronAPI?.downloadServerFileAndDelete) {
      Object.values(currentOutputFiles).filter(Boolean).forEach(filePath => window.electronAPI.downloadServerFileAndDelete(filePath));
      setTimeout(() => window.electronAPI.cleanupWebEpisodeTemp?.(episode).catch(() => {}), 8000);
      document.getElementById('gen-status-text').textContent = '网页端文件已开始下载到本地，服务器临时文件将在下载后删除。';
    }
    document.getElementById('btn-generate').disabled = false;
    await setNextEpisodeNumber();
  } catch (err) {
    document.getElementById('gen-progress').classList.add('hidden');
    document.getElementById('btn-generate').disabled = false;
    alert('生成失败：' + err.message);
  }
}

function openOutputFile(type) {
  if (currentOutputFiles[type]) {
    window.electronAPI.openFile(currentOutputFiles[type]);
  }
}

function openOutputFolder() {
  window.electronAPI.getOutputDir().then(p => window.electronAPI.openFolder(p));
}

function formatFileSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function formatAssetTime(ms) {
  return new Date(ms).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

async function deleteAsset(filePath, label, reload) {
  if (!confirm(`确定删除 ${label}？此操作会删除本地文件。`)) return;
  await window.electronAPI.deleteFile(filePath);
  await reload();
}

async function deleteEpisode(number) {
  if (!confirm(`确定删除第 ${number} 集及其音频、字幕、文本和元数据？`)) return;
  await window.electronAPI.deleteEpisode(number);
  await loadEpisodes();
  await loadHomeData();
}

async function loadMusicAssets() {
  const list = document.getElementById('music-asset-list');
  list.replaceChildren();
  const assets = await window.electronAPI.listMusicAssets();
  if (!assets.length) {
    const empty = document.createElement('div');
    empty.className = 'text-sm text-muted';
    empty.textContent = '还没有本地音乐文件。';
    list.appendChild(empty);
    return;
  }
  assets.forEach(asset => {
    const row = document.createElement('div');
    row.className = 'flex items-center justify-between bg-gray-50 rounded-xl p-3';
    const info = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'font-medium text-sm';
    name.textContent = asset.name;
    const meta = document.createElement('div');
    meta.className = 'text-xs text-muted';
    meta.textContent = `${formatFileSize(asset.size)} · ${formatAssetTime(asset.mtimeMs)}`;
    info.append(name, meta);
    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-2';
    const play = document.createElement('button');
    play.className = 'text-xs bg-gray-200 text-text px-3 py-1 rounded-lg hover:bg-gray-300';
    play.textContent = '试听';
    play.addEventListener('click', () => {
      currentMusicFile = asset.path;
      const player = document.getElementById('music-player');
      player.src = fileUrl(asset.path);
      player.load();
      document.getElementById('music-result').classList.remove('hidden');
    });
    const open = document.createElement('button');
    open.className = 'text-xs btn-secondary text-white px-3 py-1 rounded-lg';
    open.textContent = '打开';
    open.addEventListener('click', () => window.electronAPI.openFile(asset.path));
    const del = document.createElement('button');
    del.className = 'text-xs bg-gray-200 text-error px-3 py-1 rounded-lg hover:bg-red-50';
    del.textContent = '删除';
    del.addEventListener('click', () => deleteAsset(asset.path, asset.name, loadMusicAssets));
    actions.append(play, open, del);
    row.append(info, actions);
    list.appendChild(row);
  });
}

async function loadImageAssets() {
  const list = document.getElementById('image-asset-list');
  list.replaceChildren();
  const assets = await window.electronAPI.listImageAssets();
  if (!assets.length) {
    const empty = document.createElement('div');
    empty.className = 'text-sm text-muted';
    empty.textContent = '还没有本地图片文件。';
    list.appendChild(empty);
    return;
  }
  assets.forEach(asset => {
    const card = document.createElement('div');
    card.className = 'bg-gray-50 rounded-xl p-3 border border-gray-200';
    const img = document.createElement('img');
    img.className = 'asset-thumb';
    img.src = fileUrl(asset.path);
    const name = document.createElement('div');
    name.className = 'text-xs font-medium mt-2';
    name.textContent = asset.name;
    const meta = document.createElement('div');
    meta.className = 'text-xs text-muted mt-1';
    meta.textContent = `${formatFileSize(asset.size)} · ${formatAssetTime(asset.mtimeMs)}`;
    const open = document.createElement('button');
    open.className = 'text-xs btn-secondary text-white px-3 py-1 rounded-lg mt-2';
    open.textContent = '打开';
    open.addEventListener('click', () => window.electronAPI.openFile(asset.path));
    const del = document.createElement('button');
    del.className = 'text-xs bg-gray-200 text-error px-3 py-1 rounded-lg mt-2';
    del.textContent = '删除';
    del.addEventListener('click', () => deleteAsset(asset.path, asset.name, loadImageAssets));
    card.append(img, name, meta, open, del);
    list.appendChild(card);
  });
}

async function generateLyrics() {
  const button = document.getElementById('btn-generate-lyrics');
  const status = document.getElementById('lyrics-status');
  button.disabled = true;
  status.className = 'text-xs text-muted mt-2';
  status.textContent = '正在生成歌词...';
  try {
    const result = await window.electronAPI.generateLyrics({
      topic: document.getElementById('lyrics-topic').value,
      style: document.getElementById('lyrics-style').value
    });
    document.getElementById('music-lyrics').value = result.lyrics;
    status.className = 'text-xs text-success mt-2';
    status.textContent = `歌词已生成：${result.model}`;
  } catch (err) {
    status.className = 'text-xs text-error mt-2';
    status.textContent = '生成失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

async function generateMusic() {
  const button = document.getElementById('btn-generate-music');
  const status = document.getElementById('music-status');
  button.disabled = true;
  status.className = 'text-xs text-muted mt-2';
  status.textContent = '正在生成音乐，可能需要几十秒...';
  try {
    const result = await window.electronAPI.generateMusic({
      title: document.getElementById('music-title').value,
      prompt: document.getElementById('music-prompt').value,
      lyrics: document.getElementById('music-lyrics').value,
      instrumental: document.getElementById('music-instrumental').checked
    });
    currentMusicFile = result.filePath;
    const player = document.getElementById('music-player');
    player.src = fileUrl(result.filePath);
    player.load();
    document.getElementById('music-result').classList.remove('hidden');
    status.className = 'text-xs text-success mt-2';
    status.textContent = result.browserLocalOnly ? `音乐已生成并开始下载到本地：${result.model}` : `音乐已生成：${result.model}`;
    if (!window.electronAPI?.isWeb) await loadMusicAssets();
  } catch (err) {
    status.className = 'text-xs text-error mt-2';
    status.textContent = '生成失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

async function generateImageAsset() {
  const button = document.getElementById('btn-generate-image');
  const status = document.getElementById('image-status');
  const prompt = document.getElementById('image-prompt').value.trim();
  if (prompt.length > 1500) {
    status.className = 'text-xs text-error';
    status.textContent = `提示词过长：${prompt.length}/1500，请删减后再生成。`;
    return;
  }
  button.disabled = true;
  status.className = 'text-xs text-muted mt-2';
  status.textContent = '正在生成图片...';
  try {
    const result = await window.electronAPI.generateImageAsset({
      type: document.getElementById('image-type').value,
      aspectRatio: document.getElementById('image-ratio').value,
      prompt
    });
    currentImageFile = result.filePath;
    document.getElementById('image-preview').src = fileUrl(result.filePath);
    document.getElementById('image-result').classList.remove('hidden');
    status.className = 'text-xs text-success mt-2';
    status.textContent = result.browserLocalOnly ? `图片已生成并开始下载到本地：${result.model}` : `图片已生成：${result.model}`;
    if (!window.electronAPI?.isWeb) await loadImageAssets();
  } catch (err) {
    status.className = 'text-xs text-error mt-2';
    status.textContent = '生成失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

function updateImagePromptCount() {
  const input = document.getElementById('image-prompt');
  const counter = document.getElementById('image-prompt-count');
  const length = input.value.length;
  counter.textContent = `${length}/1500`;
  counter.className = length > 1450 ? 'text-xs text-warning' : 'text-xs text-muted';
}

async function cancelGeneration() {
  await window.electronAPI.cancelGeneration();
  document.getElementById('gen-progress').classList.add('hidden');
  document.getElementById('btn-generate').disabled = false;
}

// ─── Episodes ───────────────────────────────────────────────────
async function loadEpisodes() {
  try {
    allEpisodes = await window.electronAPI.listEpisodes();
    const episodes = getFilteredEpisodes();
    if (!episodes.length) {
      document.getElementById('ep-list').innerHTML = '<div class="text-sm text-muted text-center py-8">还没有剧集，去生成第一集吧！</div>';
      return;
    }
    renderEpisodeList(episodes);
  } catch (e) {
    document.getElementById('ep-list').innerHTML = '<div class="text-sm text-error">加载剧集失败。</div>';
  }
}

function getFilteredEpisodes() {
  const keyword = document.getElementById('ep-search').value.trim();
  const sort = document.getElementById('ep-sort').value;
  return allEpisodes
    .filter(ep => !keyword || ep.number.includes(keyword) || (ep.model || '').includes(keyword))
    .sort((a, b) => sort === 'oldest'
      ? parseInt(a.number) - parseInt(b.number)
      : parseInt(b.number) - parseInt(a.number));
}

function renderEpisodeList(episodes) {
  const list = document.getElementById('ep-list');
  list.replaceChildren();
  episodes.forEach(ep => {
    const card = document.createElement('div');
    card.className = 'episode-card bg-white rounded-2xl p-4 shadow-sm border border-gray-100';
    const row = document.createElement('div');
    row.className = 'episode-row';
    const left = document.createElement('div');
    left.className = 'episode-info flex items-center gap-3';
    const icon = document.createElement('span');
    icon.className = 'text-2xl';
    icon.textContent = '🎙️';
    const copy = document.createElement('div');
    copy.className = 'episode-copy';
    const title = document.createElement('div');
    title.className = 'font-semibold episode-title';
    title.textContent = ep.summary ? `第 ${ep.number} 集 · ${ep.summary}` : `第 ${ep.number} 集`;
    const meta = document.createElement('div');
    meta.className = 'text-xs text-muted';
    meta.textContent = `${ep.lineCount || 0} 句 · ${ep.duration ? formatDuration(ep.duration) : '未知时长'} · ${ep.model || '音频'}`;
    copy.append(title, meta);
    left.append(icon, copy);
    const actions = document.createElement('div');
    actions.className = 'episode-actions';
    addEpisodeButton(actions, ep.mp3, '▶ 播放', 'episode-action bg-gray-100 text-text hover:bg-gray-200');
    addEpisodeButton(actions, ep.mp3, '🎵 MP3', 'episode-action btn-primary text-white');
    addEpisodeButton(actions, ep.wav, '📀 WAV', 'episode-action btn-secondary text-white');
    addEpisodeButton(actions, ep.srt, '📝 SRT', 'episode-action bg-gray-200 text-text hover:bg-gray-300');
    const del = document.createElement('button');
    del.className = 'episode-action bg-gray-200 text-error hover:bg-red-50';
    del.textContent = '删除';
    del.addEventListener('click', () => deleteEpisode(ep.number));
    actions.appendChild(del);
    row.append(left, actions);
    card.appendChild(row);
    list.appendChild(card);
  });
}

function addEpisodeButton(container, filePath, label, className) {
  if (!filePath) return;
  const button = document.createElement('button');
  button.className = className;
  button.textContent = label;
  button.addEventListener('click', () => window.electronAPI.openFile(filePath));
  container.appendChild(button);
}

function filterEpisodes() {
  renderEpisodeList(getFilteredEpisodes());
}

function bindUI() {
  populateVoiceSelects();
  document.querySelectorAll('.nav-item[data-page]').forEach(button => {
    button.addEventListener('click', () => showPage(button.dataset.page));
  });
  document.querySelectorAll('[data-page-target]').forEach(button => {
    button.addEventListener('click', () => showPage(button.dataset.pageTarget));
  });
  document.querySelectorAll('[data-action="new-episode"]').forEach(button => {
    button.addEventListener('click', async () => {
      showPage('generator');
      await resetGenerator();
    });
  });
  document.querySelectorAll('[data-action="open-output"]').forEach(button => {
    button.addEventListener('click', openOutputFolder);
  });
  document.querySelectorAll('[data-action="quit"]').forEach(button => {
    button.addEventListener('click', () => window.close());
  });

  document.getElementById('btn-load-template').addEventListener('click', loadTemplate);
  document.getElementById('btn-ai-script').addEventListener('click', generateScriptWithAI);
  document.getElementById('btn-clear-script').addEventListener('click', clearScript);
  document.getElementById('btn-generate').addEventListener('click', startGeneration);
  document.getElementById('btn-cancel-gen').addEventListener('click', cancelGeneration);
  document.getElementById('btn-save-settings').addEventListener('click', saveAllSettings);
  document.getElementById('btn-select-copy-media').addEventListener('click', selectCopywritingMedia);
  document.getElementById('btn-extract-copywriting').addEventListener('click', extractCopywriting);
  document.getElementById('btn-reset-copywriting').addEventListener('click', resetCopywritingForm);
  document.getElementById('btn-select-voxcpm-reference').addEventListener('click', selectVoxCpmReference);
  document.getElementById('btn-generate-voxcpm').addEventListener('click', generateVoxCpmVoice);
  document.getElementById('btn-reset-voxcpm').addEventListener('click', resetVoxCpmForm);
  document.getElementById('btn-open-voxcpm-file').addEventListener('click', () => {
    if (currentVoxCpmFile) window.electronAPI.openFile(currentVoxCpmFile);
  });
  document.getElementById('btn-open-copy-transcript').addEventListener('click', () => {
    if (currentTranscriptFile) window.electronAPI.openFile(currentTranscriptFile);
  });
  document.getElementById('btn-open-copy-file').addEventListener('click', () => {
    if (currentCopyFile) window.electronAPI.openFile(currentCopyFile);
  });
  document.getElementById('btn-test-model').addEventListener('click', testModelConnection);
  document.getElementById('btn-test-text-model').addEventListener('click', testTextModelConnection);
  document.getElementById('btn-test-lyrics-model').addEventListener('click', testLyricsConnection);
  document.getElementById('btn-test-music-model').addEventListener('click', testMusicConnection);
  document.getElementById('btn-test-image-model').addEventListener('click', testImageConnection);
  document.querySelectorAll('[data-capability-test]').forEach(button => {
    button.addEventListener('click', () => testMiniMaxCapability(button.dataset.capabilityTest, button));
  });
  document.getElementById('btn-generate-lyrics').addEventListener('click', generateLyrics);
  document.getElementById('btn-generate-music').addEventListener('click', generateMusic);
  document.getElementById('btn-refresh-music-assets').addEventListener('click', loadMusicAssets);
  document.getElementById('btn-open-music').addEventListener('click', () => {
    if (currentMusicFile) window.electronAPI.openFile(currentMusicFile);
  });
  document.getElementById('btn-generate-image').addEventListener('click', generateImageAsset);
  document.getElementById('btn-refresh-image-assets').addEventListener('click', loadImageAssets);
  document.getElementById('btn-open-image').addEventListener('click', () => {
    if (currentImageFile) window.electronAPI.openFile(currentImageFile);
  });
  document.getElementById('image-prompt').addEventListener('input', updateImagePromptCount);
  updateImagePromptCount();
  if (typeof updateVideoMode === 'function') updateVideoMode();
  if (typeof updateVideoPromptCount === 'function') updateVideoPromptCount();
  document.getElementById('ep-search').addEventListener('input', filterEpisodes);
  document.getElementById('ep-sort').addEventListener('change', filterEpisodes);
  document.getElementById('gen-script').addEventListener('input', parseScript);
  document.getElementById('gen-episode-num').addEventListener('change', () => {
    const val = document.getElementById('gen-episode-num').value.replace(/\D/g, '').slice(-3);
    document.getElementById('gen-episode-num').value = val.padStart(3, '0');
  });

  document.querySelectorAll('[data-voice-role]').forEach(select => {
    select.addEventListener('change', () => updatePreview(select.dataset.voiceRole));
  });
  document.querySelectorAll('[data-speed-role]').forEach(input => {
    input.addEventListener('input', () => updatePreview(input.dataset.speedRole));
  });
  document.querySelectorAll('[data-pause-role]').forEach(input => {
    input.addEventListener('input', () => updatePreview(input.dataset.pauseRole));
  });
  ['ai-script-language', 'ai-script-mode', 'ai-script-speaker-count', 'ai-script-primary-speaker'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', updateScriptOptionUI);
  });
  document.getElementById('ai-script-language-custom')?.addEventListener('input', updateScriptOptionUI);
  document.querySelectorAll('[data-preview-role]').forEach(button => {
    button.addEventListener('click', () => previewVoice(button.dataset.previewRole, button.dataset.previewSelect, button));
  });
  document.querySelectorAll('[data-output-type]').forEach(button => {
    button.addEventListener('click', () => openOutputFile(button.dataset.outputType));
  });
  updateScriptOptionUI();
}

function collectSettingsForm() {
  const apiBaseUrl = document.getElementById('set-api-base-url').value.trim().replace(/\/+$/, '') || 'https://ai.xunlian.co/v1';
  return {
    apiKey: document.getElementById('set-api-key').value,
    apiBaseUrl,
    textApiBaseUrl: apiBaseUrl,
    musicApiBaseUrl: apiBaseUrl,
    imageApiBaseUrl: apiBaseUrl,
    videoApiBaseUrl: apiBaseUrl,
    voiceCloneApiBaseUrl: '',
    voiceCloneApiKey: '',
    model: document.getElementById('set-model').value,
    textModel: document.getElementById('set-text-model').value.trim() || 'MiniMax-M2.7',
    musicModel: normalizeMusicModel(document.getElementById('set-music-model').value),
    imageModel: document.getElementById('set-image-model').value.trim() || 'image-01',
    videoModel: 'MiniMax-Hailuo-2.3',
    voxcpm: {
      modelId: 'openbmb/VoxCPM-0.5B',
      device: document.getElementById('voxcpm-device')?.value || 'auto',
      cfgValue: Number(document.getElementById('voxcpm-cfg')?.value || 2),
      inferenceTimesteps: Number(document.getElementById('voxcpm-steps')?.value || 10),
      denoise: Boolean(document.getElementById('voxcpm-denoise')?.checked),
      normalize: false,
      noOptimize: Boolean(document.getElementById('voxcpm-no-optimize')?.checked),
      localFilesOnly: false
    },
    customVoices: currentCustomVoices,
    voices: {
      mom: {
        voiceId: document.getElementById('set-voice-mom').value,
        speed: document.getElementById('speed-Mom')?.value || ROLE_BY_ID.Mom.speed,
        pause: document.getElementById('pause-Mom')?.value || ROLE_BY_ID.Mom.pause
      },
      dyson: {
        voiceId: document.getElementById('set-voice-dyson').value,
        speed: document.getElementById('speed-Dyson')?.value || ROLE_BY_ID.Dyson.speed,
        pause: document.getElementById('pause-Dyson')?.value || ROLE_BY_ID.Dyson.pause
      },
      dane: {
        voiceId: document.getElementById('set-voice-dane').value,
        speed: document.getElementById('speed-Dane')?.value || ROLE_BY_ID.Dane.speed,
        pause: document.getElementById('pause-Dane')?.value || ROLE_BY_ID.Dane.pause
      }
    }
  };
}

function handleBrowserLocalDownload(result) {
  if (!window.electronAPI?.isWeb || !result?.browserLocalOnly || !window.electronAPI.downloadGeneratedAsset) return false;
  window.electronAPI.downloadGeneratedAsset(result);
  return true;
}

async function testModelConnection() {
  const button = document.getElementById('btn-test-model');
  const status = document.getElementById('model-test-status');
  if (!window.electronAPI?.testModelConnection) {
    status.className = 'text-xs text-error';
    status.textContent = '请在 Electron 应用窗口中测试模型；普通 file:// 浏览器预览无法访问本地主进程。';
    return;
  }
  button.disabled = true;
  status.className = 'text-xs text-muted';
  status.textContent = '正在发送测试请求...';
  try {
    const result = await window.electronAPI.testModelConnection(collectSettingsForm());
    const downloaded = handleBrowserLocalDownload(result);
    status.className = 'text-xs text-success';
    status.textContent = downloaded ? `连接成功：${result.model} / ${result.voiceId} · 已开始下载到本地` : `连接成功：${result.model} / ${result.voiceId}`;
  } catch (err) {
    status.className = 'text-xs text-error';
    status.textContent = '连接失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

async function testTextModelConnection() {
  const button = document.getElementById('btn-test-text-model');
  const status = document.getElementById('text-model-test-status');
  if (!window.electronAPI?.testTextModelConnection) {
    status.className = 'text-xs text-error';
    status.textContent = '请在 Electron 应用窗口中测试文本模型；普通 file:// 浏览器预览无法访问本地主进程。';
    return;
  }
  button.disabled = true;
  status.className = 'text-xs text-muted';
  status.textContent = '正在发送测试请求...';
  try {
    const result = await window.electronAPI.testTextModelConnection(collectSettingsForm());
    status.className = 'text-xs text-success';
    status.textContent = `连接成功：${result.model}`;
  } catch (err) {
    status.className = 'text-xs text-error';
    status.textContent = '连接失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

async function runSettingsTest({ buttonId, statusId, apiName, label, consumes }) {
  const button = document.getElementById(buttonId);
  const status = document.getElementById(statusId);
  if (!window.electronAPI?.[apiName]) {
    status.className = 'text-xs text-error';
    status.textContent = '请在 Electron 应用窗口中测试；普通 file:// 浏览器预览无法访问本地主进程。';
    return;
  }
  button.disabled = true;
  status.className = consumes ? 'text-xs text-warning' : 'text-xs text-muted';
  status.textContent = consumes ? '正在发送真实生成测试请求...' : '正在发送测试请求...';
  try {
    const result = await window.electronAPI[apiName](collectSettingsForm());
    const downloaded = handleBrowserLocalDownload(result);
    status.className = 'text-xs text-success';
    status.textContent = downloaded ? `连接成功：${result.model || label} · 已开始下载到本地` : `连接成功：${result.model || label}`;
  } catch (err) {
    status.className = 'text-xs text-error';
    status.textContent = '连接失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

function testLyricsConnection() {
  return runSettingsTest({
    buttonId: 'btn-test-lyrics-model',
    statusId: 'lyrics-model-test-status',
    apiName: 'testLyricsConnection',
    label: 'lyrics_generation',
    consumes: false
  });
}

function testMusicConnection() {
  return runSettingsTest({
    buttonId: 'btn-test-music-model',
    statusId: 'music-model-test-status',
    apiName: 'testMusicConnection',
    label: 'music-2.6',
    consumes: true
  });
}

function testImageConnection() {
  return runSettingsTest({
    buttonId: 'btn-test-image-model',
    statusId: 'image-model-test-status',
    apiName: 'testImageConnection',
    label: 'image-01',
    consumes: true
  });
}

function formatCapabilityResult(result, fallback) {
  const model = result?.model || result?.requestedModel || fallback;
  if (result?.browserLocalOnly) return `成功：${model} · 已开始下载到本地`;
  if (result?.filePath) return `成功：${model} · 已保存文件`;
  if (result?.reply) return `成功：${model} · ${result.reply}`;
  if (result?.script) return `成功：${model} · 已返回文本`;
  return `成功：${model}`;
}

async function testMiniMaxCapability(capability, button) {
  const status = document.querySelector(`[data-capability-status="${capability}"]`);
  if (!window.electronAPI?.testMiniMaxCapability) {
    status.className = 'text-xs text-error mt-2';
    status.textContent = '当前运行环境不支持能力测试。';
    return;
  }
  button.disabled = true;
  status.className = 'text-xs text-warning mt-2';
  status.textContent = ['music_v26', 'music_cover', 'image_generation'].includes(capability)
    ? '正在执行真实生成测试，可能产生 API 消耗...'
    : '正在发送测试请求...';
  try {
    const result = await window.electronAPI.testMiniMaxCapability(collectSettingsForm(), capability);
    handleBrowserLocalDownload(result);
    status.className = 'text-xs text-success mt-2';
    status.textContent = formatCapabilityResult(result, capability);
    if (result?.filePath && !result?.browserLocalOnly) {
      const openButton = document.createElement('button');
      openButton.className = 'ml-2 underline';
      openButton.textContent = '打开';
      openButton.addEventListener('click', () => window.electronAPI.openFile(result.filePath));
      status.appendChild(openButton);
    }
  } catch (err) {
    status.className = 'text-xs text-error mt-2';
    status.textContent = '失败：' + err.message;
  } finally {
    button.disabled = false;
  }
}

// ─── Settings ──────────────────────────────────────────────────
async function loadSettings() {
  try {
    const s = await window.electronAPI.getSettings();
    currentCustomVoices = normalizeCustomVoices(s.customVoices || []);
    populateVoiceSelects(currentCustomVoices);
    document.getElementById('set-api-key').value = '';
    document.getElementById('api-key-status').textContent = s.hasApiKey ? '已保存密钥；留空保存会继续保留。' : '尚未配置密钥。';
    document.getElementById('api-key-status').className = 'text-xs mt-1 ' + (s.hasApiKey ? 'text-success' : 'text-warning');
    document.getElementById('set-api-base-url').value = s.apiBaseUrl || 'https://ai.xunlian.co/v1';
    document.getElementById('set-model').value = s.model || 'speech-2.8-hd';
    document.getElementById('set-text-model').value = s.textModel || 'MiniMax-M2.7';
    document.getElementById('set-music-model').value = normalizeMusicModel(s.musicModel);
    document.getElementById('set-image-model').value = s.imageModel || 'image-01';
    if (s.voxcpm) {
      document.getElementById('voxcpm-device').value = s.voxcpm.device || 'auto';
      document.getElementById('voxcpm-cfg').value = s.voxcpm.cfgValue || 2.0;
      document.getElementById('voxcpm-steps').value = s.voxcpm.inferenceTimesteps || 10;
      document.getElementById('voxcpm-denoise').checked = Boolean(s.voxcpm.denoise);
      document.getElementById('voxcpm-no-optimize').checked = Boolean(s.voxcpm.noOptimize);
    }
    document.getElementById('set-voice-mom').value = s.voices?.mom?.voiceId || 'English_CalmWoman';
    document.getElementById('set-voice-dyson').value = s.voices?.dyson?.voiceId || 'clever_boy';
    document.getElementById('set-voice-dane').value = s.voices?.dane?.voiceId || 'cute_boy';
    renderVoiceConfigCards();
    document.getElementById('set-output-dir').value = await window.electronAPI.getOutputDir();
    await loadRuntimeStatus();
  } catch (e) { console.error(e); }
}

async function loadRuntimeStatus() {
  const status = await window.electronAPI.getSystemStatus();
  const container = document.getElementById('runtime-status');
  container.replaceChildren();
  [
    ['Python', status.python],
    ['ffmpeg', status.ffmpeg],
    ['ffprobe', status.ffprobe],
    ['VoxCPM2 Python 包', status.voxcpm],
    ['soundfile Python 包', status.soundfile]
  ].forEach(([label, value]) => {
    const row = document.createElement('div');
    row.className = value ? 'text-success' : 'text-error';
    row.textContent = value ? `✓ ${label}: ${value}` : `✕ ${label}: 未找到`;
    container.appendChild(row);
  });
}

async function saveAllSettings() {
  const settings = collectSettingsForm();
  await window.electronAPI.saveSettings(settings);
  document.getElementById('api-key-status').textContent = '✅ 已保存！';
  document.getElementById('api-key-status').className = 'text-xs mt-1 text-success';
  setTimeout(() => { document.getElementById('api-key-status').textContent = ''; }, 3000);
}

// ─── Init ───────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  bindUI();
  loadHomeData();
  loadSettings();
});
