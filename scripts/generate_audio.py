#!/usr/bin/env python3
"""
Family English Studio — Audio Generator
Uses MiniMax Speech API to generate multi-character English audio.

Usage:
    python3 generate_audio.py [episode_number]
    python3 generate_audio.py 001

Environment:
    MINIMAX_API_KEY  — MiniMax API key (required)
    MINIMAX_BASE_URL — MiniMax-compatible relay base URL (optional)
    MINIMAX_GROUP_ID — MiniMax Group ID (optional for compatible relays)
"""

import os
import sys
import re
import json
import time
import subprocess
import shutil
import tempfile
import base64
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import urlparse

# ── Project root ────────────────────────────────────────────────────────────
PROJECT_ROOT = Path(__file__).resolve().parent.parent
SCRIPT_DIR   = Path(__file__).resolve().parent
INPUT_DIR    = Path(os.environ.get("FEC_INPUT_DIR", str(PROJECT_ROOT / "input")))
OUTPUT_DIR   = Path(os.environ.get("FEC_OUTPUT_DIR", str(PROJECT_ROOT / "output")))
SEGMENTS_DIR = Path(os.environ.get("FEC_SEGMENTS_DIR", str(PROJECT_ROOT / "segments")))

# ── API config ───────────────────────────────────────────────────────────────
def normalize_minimax_base_url(value: str) -> str:
    base_url = (value or "https://api.minimax.io/v1").strip().rstrip("/")
    if re.match(r"^https?://[^/]+$", base_url):
        return f"{base_url}/v1"
    return base_url


BASE_URL     = normalize_minimax_base_url(os.environ.get("MINIMAX_BASE_URL", "https://api.minimax.io/v1"))
T2A_ENDPOINT = f"{BASE_URL}/t2a_v2"

def is_xunlian_relay() -> bool:
    try:
        return urlparse(BASE_URL).hostname == "ai.xunlian.co"
    except Exception:
        return False

def relay_speech_model(model: str) -> str:
    value = (model or "").strip()
    if value == "speech-2.8-hd":
        return "tts-1-hd"
    if value.startswith("tts-") or value.startswith("gpt-audio-"):
        return value
    return value

# ── Role definitions ─────────────────────────────────────────────────────────
ROLES = {
    "Mom": {
        "voice_id": "English_CalmWoman",
        "fallback_voice_ids": ["English_Serious-Professional", "English_CalmMan"],
        "speed":   0.93,
        "vol":     1.0,
        "pitch":   0,
        "pause_ms": 300,
        "style":   "warm, clear, patient, friendly",
    },
    "Dyson": {
        "voice_id": "clever_boy",
        "fallback_voice_ids": ["cute_boy", "English_Whispering_girl"],
        "speed":   0.96,
        "vol":     1.0,
        "pitch":   0,
        "pause_ms": 280,
        "style":   "clever, curious, confident, 10-year-old boy",
    },
    "Dane": {
        "voice_id": "cute_boy",
        "fallback_voice_ids": [
            "clever_boy",
            "lovely_girl",
            "Sweet_Girl",
        ],
        "speed":   0.86,
        "vol":     1.0,
        "pitch":   0,
        "pause_ms": 350,
        "style":   "cute, short sentences, 3-year-old toddler",
    },
}

# Valid roles for parsing
VALID_ROLES = list(ROLES.keys())

# ── Audio output settings ────────────────────────────────────────────────────
MP3_BITRATE  = "128k"
WAV_FORMAT   = "wav"
SAMPLE_RATE  = 32000
AUDIO_CHANNEL = 1
CUSTOM_VOICES = {}
_VOXCPM_MODEL = None

# ── ─────────────────────────────────────────────────────────────────────────

def env_float(key: str, default: float) -> float:
    raw = os.environ.get(key, "").strip()
    if not raw:
        return default
    try:
        return float(raw)
    except ValueError:
        print(f"[WARN] Ignoring invalid float for {key}: {raw}")
        return default

def env_int(key: str, default: int) -> int:
    raw = os.environ.get(key, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        print(f"[WARN] Ignoring invalid integer for {key}: {raw}")
        return default

def env_bool(key: str, default: bool = True) -> bool:
    raw = os.environ.get(key, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}

def apply_env_overrides():
    global CUSTOM_VOICES, VALID_ROLES
    try:
        custom_items = json.loads(os.environ.get("FEC_CUSTOM_VOICES_JSON", "[]") or "[]")
        CUSTOM_VOICES = {
            item.get("voiceId"): item
            for item in custom_items
            if isinstance(item, dict) and item.get("voiceId")
        }
    except Exception as e:
        print(f"[WARN] Ignoring invalid FEC_CUSTOM_VOICES_JSON: {e}")
        CUSTOM_VOICES = {}
    try:
        dynamic_roles = json.loads(os.environ.get("FEC_ROLES_JSON", "[]") or "[]")
        if isinstance(dynamic_roles, list) and dynamic_roles:
            ROLES.clear()
            for item in dynamic_roles:
                if not isinstance(item, dict):
                    continue
                role = str(item.get("role") or "").strip()
                if not role or not re.match(r"^[A-Za-z][A-Za-z0-9_-]{0,30}$", role):
                    continue
                voice_id = str(item.get("voiceId") or item.get("voice_id") or "English_CalmWoman").strip()
                fallbacks = item.get("fallbackVoiceIds") or item.get("fallback_voice_ids") or []
                if isinstance(fallbacks, str):
                    fallbacks = [fallbacks]
                ROLES[role] = {
                    "voice_id": voice_id,
                    "fallback_voice_ids": [str(v).strip() for v in fallbacks if str(v).strip() and str(v).strip() != voice_id],
                    "speed": float(item.get("speed") or 1.0),
                    "vol": float(item.get("vol") or 1.0),
                    "pitch": float(item.get("pitch") or 0),
                    "pause_ms": int(float(item.get("pause") or item.get("pause_ms") or 300)),
                    "style": str(item.get("profile") or item.get("style") or "natural spoken voice"),
                }
            if ROLES:
                VALID_ROLES = list(ROLES.keys())
    except Exception as e:
        print(f"[WARN] Ignoring invalid FEC_ROLES_JSON: {e}")
    role_env = {
        "Mom": "MOM",
        "Dyson": "DYSON",
        "Dane": "DANE",
    }
    for role, suffix in role_env.items():
        if role not in ROLES:
            continue
        voice_id = os.environ.get(f"FEC_VOICE_{suffix}", "").strip()
        if voice_id:
            ROLES[role]["voice_id"] = voice_id
        ROLES[role]["speed"] = env_float(f"FEC_SPEED_{suffix}", ROLES[role]["speed"])
        ROLES[role]["pause_ms"] = env_int(f"FEC_PAUSE_{suffix}", ROLES[role]["pause_ms"])

def ensure_dirs():
    for directory in (INPUT_DIR, OUTPUT_DIR, SEGMENTS_DIR):
        directory.mkdir(parents=True, exist_ok=True)

def require_executable(name: str):
    if not shutil.which(name):
        raise RuntimeError(f"Required executable not found: {name}. Please install ffmpeg.")

def get_env(key: str, required=True) -> str:
    val = os.environ.get(key, "").strip()
    if not val and required:
        raise RuntimeError(f"Environment variable '{key}' is not set. Please set it before running.")
    return val

def get_api_headers() -> dict:
    return {
        "Authorization": f"Bearer {get_env('MINIMAX_API_KEY')}",
        "Content-Type":  "application/json",
    }

def check_api_health() -> dict:
    """Ping MiniMax API to verify credentials and get voice list."""
    import urllib.request
    import urllib.parse

    group_id = get_env("MINIMAX_GROUP_ID", required=False)
    if not group_id:
        print("[INFO] MINIMAX_GROUP_ID is empty; skipping voice list check.")
        return {"voices": []}

    url = f"{BASE_URL}/voice?group_id={urllib.parse.quote(group_id)}"

    req = urllib.request.Request(url, headers=get_api_headers())
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode())
            return data
    except urllib.error.HTTPError as e:
        error_body = e.read().decode(errors="ignore")
        raise RuntimeError(f"API health check failed ({e.code}): {error_body[:500]}")
    except Exception as e:
        raise RuntimeError(f"API health check failed: {e}")

def get_available_voice_ids() -> set:
    """Return set of voice_id strings currently active on the account."""
    try:
        data = check_api_health()
        voices = data.get("data", {}).get("voices", []) or data.get("voices", [])
        return {v["voice_id"] for v in voices if isinstance(v, dict) and "voice_id" in v}
    except Exception as e:
        print(f"[WARN] Could not fetch voice list: {e}")
        return set()

def select_best_voice(role: str, available: set) -> str:
    """Pick the first usable voice_id from preferred → fallbacks."""
    cfg = ROLES[role]
    if cfg["voice_id"] in CUSTOM_VOICES:
        print(f"  [{role}] using local custom voice: {cfg['voice_id']}")
        return cfg["voice_id"]
    preferred = [cfg["voice_id"]] + cfg["fallback_voice_ids"]
    for vid in preferred:
        if vid in available:
            print(f"  [{role}] using voice: {vid}")
            return vid
    # Last resort — use preferred anyway
    print(f"  [{role}] WARNING: no preferred voices found, using {cfg['voice_id']}")
    return cfg["voice_id"]

def call_t2a(text: str, voice_id: str, speed: float, vol: float, pitch: float,
             model: str = "speech-2.8-hd") -> bytes:
    """Call MiniMax text-to-audio API. Returns raw audio bytes."""
    import urllib.request
    import urllib.error

    if is_xunlian_relay():
        payload = {
            "model": relay_speech_model(model),
            "input": text,
            "voice": voice_id,
            "response_format": "mp3",
            "speed": speed,
        }
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            f"{BASE_URL}/audio/speech",
            data=data,
            headers={**get_api_headers(), "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                content_type = resp.headers.get("content-type", "")
                raw = resp.read()
                if "json" not in content_type:
                    return raw
                result = json.loads(raw.decode())
                data_obj = result.get("data")
                media = result.get("url") or result.get("audio_url") or result.get("audio")
                if not media and isinstance(data_obj, dict):
                    media = data_obj.get("url") or data_obj.get("audio_url") or data_obj.get("audio")
                if not media and isinstance(data_obj, list) and data_obj:
                    first = data_obj[0]
                    if isinstance(first, dict):
                        media = first.get("url") or first.get("audio_url") or first.get("audio")
                    elif isinstance(first, str):
                        media = first
                if not media:
                    raise RuntimeError(f"relay speech response has no audio: {str(result)[:300]}")
                if isinstance(media, str) and media.startswith("http"):
                    with urllib.request.urlopen(media, timeout=120) as audio_resp:
                        return audio_resp.read()
                clean = str(media).split(",", 1)[-1]
                return base64.b64decode(clean)
        except urllib.error.HTTPError as e:
            error_body = e.read().decode(errors="ignore")
            raise RuntimeError(f"Relay speech HTTP error ({e.code}): {error_body[:500]}")
        except Exception as e:
            raise RuntimeError(f"Relay speech API error: {e}")

    payload = {
        "model": model,
        "text": text,
        "stream": False,
        "voice_setting": {
            "voice_id": voice_id,
            "speed": speed,
            "vol": vol,
            "pitch": pitch,
        },
        "audio_setting": {
            "sample_rate": SAMPLE_RATE,
            "bitrate": 128000,
            "format": "mp3",
            "channel": AUDIO_CHANNEL,
        },
        "output_format": "hex",
        "subtitle_enable": True,
    }

    data = json.dumps(payload).encode("utf-8")

    req = urllib.request.Request(
        T2A_ENDPOINT,
        data=data,
        headers={**get_api_headers(), "Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            result = json.loads(resp.read().decode())
            status = result.get("base_resp", {}).get("status_code", 0)
            if status != 0:
                msg = result.get("base_resp", {}).get("status_msg", "unknown error")
                raise RuntimeError(f"T2A API error ({status}): {msg}")
            # Decode hex audio
            audio_hex = result["data"]["audio"]
            return bytes.fromhex(audio_hex)
    except urllib.error.HTTPError as e:
        error_body = e.read().decode(errors="ignore")
        raise RuntimeError(f"T2A HTTP error ({e.code}): {error_body[:500]}")
    except Exception as e:
        raise RuntimeError(f"T2A API error: {e}")

def generate_segment(text: str, role: str, voice_id: str,
                     speed: float, vol: float, pitch: float,
                     output_path: Path, model: str) -> float:
    """Generate one audio segment. Returns duration in seconds."""
    if voice_id in CUSTOM_VOICES and CUSTOM_VOICES[voice_id].get("engine") == "voxcpm":
        return generate_voxcpm_segment(text, CUSTOM_VOICES[voice_id], output_path)
    audio_bytes = call_t2a(text, voice_id, speed, vol, pitch, model)
    output_path.write_bytes(audio_bytes)
    # Get duration via ffprobe
    duration = get_audio_duration(output_path)
    return duration

def get_voxcpm_model(model_id: str = "openbmb/VoxCPM-0.5B", denoise: bool = False):
    global _VOXCPM_MODEL
    if _VOXCPM_MODEL is not None:
        return _VOXCPM_MODEL
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    from voxcpm import VoxCPM
    _VOXCPM_MODEL = VoxCPM.from_pretrained(model_id, load_denoiser=denoise)
    return _VOXCPM_MODEL

def generate_voxcpm_segment(text: str, voice_cfg: dict, output_path: Path) -> float:
    import soundfile as sf
    prompt_wav_path = voice_cfg.get("promptWavPath") or voice_cfg.get("referencePath")
    prompt_text = voice_cfg.get("promptText")
    if not prompt_wav_path or not prompt_text:
        raise RuntimeError(f"VoxCPM 音色 {voice_cfg.get('voiceId')} 缺少参考音频或参考音频逐字稿。")
    prompt_wav_path = str(prompt_wav_path)
    if not Path(prompt_wav_path).exists():
        raise RuntimeError(f"VoxCPM 参考音频不存在：{prompt_wav_path}")
    model = get_voxcpm_model(
        voice_cfg.get("modelId") or "openbmb/VoxCPM-0.5B",
        bool(voice_cfg.get("denoise", False))
    )
    wav = model.generate(
        text=text,
        prompt_wav_path=prompt_wav_path,
        prompt_text=str(prompt_text),
        cfg_value=float(voice_cfg.get("cfgValue") or 2.0),
        inference_timesteps=int(voice_cfg.get("inferenceTimesteps") or 10),
        normalize=bool(voice_cfg.get("normalize", False)),
        denoise=bool(voice_cfg.get("denoise", False)),
    )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        temp_wav = Path(tmp.name)
    try:
        sf.write(str(temp_wav), wav, model.tts_model.sample_rate)
        subprocess.run([
            "ffmpeg", "-y", "-i", str(temp_wav),
            "-acodec", "libmp3lame",
            "-b:a", MP3_BITRATE,
            "-ar", str(SAMPLE_RATE),
            "-ac", str(AUDIO_CHANNEL),
            str(output_path),
        ], capture_output=True, check=True)
    finally:
        try:
            temp_wav.unlink()
        except Exception:
            pass
    return get_audio_duration(output_path)

def get_audio_duration(path: Path) -> float:
    """Get audio duration in seconds using ffprobe."""
    cmd = [
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(path),
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, check=True)
        return float(result.stdout.strip())
    except Exception:
        return 0.0

def ms_to_srt_time(ms: int) -> str:
    """Convert milliseconds to SRT timestamp format: HH:MM:SS,mmm"""
    seconds  = ms // 1000
    millis  = ms % 1000
    hours   = seconds // 3600
    minutes = (seconds % 3600) // 60
    seconds = seconds % 60
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{millis:03d}"

def build_master_audio(segments: list, output_mp3: Path, output_wav):
    """Concatenate segment MP3s into a single file with silence gaps."""
    import tempfile

    # segments: list of (audio_path, pause_ms)
    concat_list = []
    temp_files = []

    with tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False) as f:
        for seg_path, pause_ms in segments:
            if pause_ms > 0:
                # Write silence segment
                silence_path = Path(tempfile.mktemp(suffix='.mp3'))
                subprocess.run([
                    "ffmpeg", "-y", "-f", "lavfi",
                    "-i", f"anullsrc=r={SAMPLE_RATE}:cl=mono",
                    "-t", str(pause_ms / 1000),
                    "-q:a", "9", "-ar", str(SAMPLE_RATE),
                    str(silence_path),
                ], capture_output=True)
                concat_list.append(str(silence_path))
                temp_files.append(str(silence_path))
            concat_list.append(str(seg_path))
        list_path = f.name

    concat_arg = "|".join(concat_list)

    # Concatenate all
    cmd = [
        "ffmpeg", "-y",
        "-i", f"concat:{concat_arg}",
        "-acodec", "libmp3lame",
        "-b:a", MP3_BITRATE,
        "-ar", str(SAMPLE_RATE),
        "-ac", str(AUDIO_CHANNEL),
        str(output_mp3),
    ]
    subprocess.run(cmd, capture_output=True, check=True)

    if output_wav:
        subprocess.run([
            "ffmpeg", "-y", "-i", str(output_mp3),
            "-acodec", "pcm_s16le",
            "-ar", str(SAMPLE_RATE),
            "-ac", str(AUDIO_CHANNEL),
            str(output_wav),
        ], capture_output=True, check=True)

    # Cleanup
    os.unlink(list_path)
    for p in temp_files:
        try:
            os.unlink(p)
        except Exception:
            pass

def parse_script(script_path: Path) -> list:
    """
    Parse script file into list of dicts:
      {'role': str, 'text': str, 'line_num': int}
    Skips unknown roles and empty lines (treated as paragraph pause).
    """
    lines = script_path.read_text(encoding="utf-8").splitlines()
    parsed = []
    for i, raw in enumerate(lines, 1):
        stripped = raw.strip()
        if not stripped:
            continue  # paragraph pause — handled via pause_ms
        role_lookup = {role.lower(): role for role in VALID_ROLES}
        # Match "Role: text"
        m = re.match(r'^(' + '|'.join(re.escape(role) for role in VALID_ROLES) + r')\s*:\s*(.+)', stripped, re.IGNORECASE)
        if not m:
            print(f"[WARN] Line {i} skipped — could not parse role: {stripped[:60]}")
            continue
        role = role_lookup.get(m.group(1).lower(), m.group(1))
        text = m.group(2).strip()
        if role not in VALID_ROLES:
            print(f"[WARN] Line {i} skipped — unknown role: {role}")
            continue
        parsed.append({"role": role, "text": text, "line_num": i})
    if not parsed:
        raise ValueError("No valid script lines found.")
    return parsed

def generate_srt(segments_info: list, output_path: Path):
    """
    Generate SRT subtitle file from segment list.
    segments_info: list of {'text', 'start_ms', 'end_ms', 'role'}
    """
    lines = []
    for i, seg in enumerate(segments_info, 1):
        start = ms_to_srt_time(seg["start_ms"])
        end   = ms_to_srt_time(seg["end_ms"])
        # Clean text for subtitle
        text  = seg["text"].replace('&', 'and').replace('<', '').replace('>', '')
        lines.append(f"{i}\n{start} --> {end}\n{text}\n")
    output_path.write_text("\n".join(lines), encoding="utf-8")

def build_topic_summary(parsed_lines: list, max_chars: int = 90) -> str:
    texts = [item["text"].strip() for item in parsed_lines[:6] if item.get("text")]
    summary = " ".join(texts)
    summary = re.sub(r"\s+", " ", summary).strip()
    if len(summary) > max_chars:
        summary = summary[:max_chars].rstrip(" ,.;:!?") + "..."
    return summary

def main(episode: str = "001"):
    apply_env_overrides()
    ensure_dirs()
    require_executable("ffmpeg")
    require_executable("ffprobe")

    episode = str(episode or "001").zfill(3)
    model = os.environ.get("FEC_MODEL", "speech-2.8-hd").strip() or "speech-2.8-hd"
    output_mp3_enabled = env_bool("FEC_OUTPUT_MP3", True)
    output_wav_enabled = env_bool("FEC_OUTPUT_WAV", True)
    output_srt_enabled = env_bool("FEC_OUTPUT_SRT", True)
    output_txt_enabled = env_bool("FEC_OUTPUT_TXT", True)
    if not any([output_mp3_enabled, output_wav_enabled, output_srt_enabled, output_txt_enabled]):
        raise RuntimeError("At least one output format must be selected.")

    print(f"\n{'='*60}")
    print(f"  Family English Studio — Episode {episode}")
    print(f"{'='*60}\n")

    # ── Check API ──────────────────────────────────────────────────────────
    print("[1/6] Checking API credentials and fetching voice list...")
    api_key  = get_env("MINIMAX_API_KEY")
    group_id = get_env("MINIMAX_GROUP_ID", required=False)
    if not api_key:
        raise RuntimeError("MINIMAX_API_KEY must be set.")

    available_voices = get_available_voice_ids()
    print(f"    Available voices: {len(available_voices)}")
    if available_voices:
        for vid in sorted(available_voices)[:20]:
            print(f"      - {vid}")
        if len(available_voices) > 20:
            print(f"      ... and {len(available_voices)-20} more")

    # Select voices
    print("\n[2/6] Selecting voices for each role...")
    voice_for_role = {}
    for role in VALID_ROLES:
        voice_for_role[role] = select_best_voice(role, available_voices)

    # ── Parse script ────────────────────────────────────────────────────────
    script_file = INPUT_DIR / f"episode_{episode}_script.txt"
    if not script_file.exists():
        raise FileNotFoundError(
            f"Script not found: {script_file}\n"
            f"Please create it and place your script there."
        )

    print(f"\n[3/6] Parsing script: {script_file}")
    parsed_lines = parse_script(script_file)
    print(f"    Found {len(parsed_lines)} lines")

    # ── Generate segments ──────────────────────────────────────────────────
    print(f"\n[4/6] Generating audio segments ({model})...\n")
    segment_files = []   # list of (path, pause_ms, seg_info_for_srt)
    seg_index = 0
    cumulative_ms = 0
    for item in parsed_lines:
        role = item["role"]
        text = item["text"]
        cfg  = ROLES[role]
        seg_index += 1

        # Prefix: 001_Mom, 002_Dyson, etc.
        prefix = f"{seg_index:03d}_{role}"
        mp3_path = SEGMENTS_DIR / f"{prefix}.mp3"

        total = len(parsed_lines)
        pct = round(seg_index / total * 100)
        print(f"    Progress: {seg_index}/{total} ({pct}%)")

        duration = generate_segment(
            text      = text,
            role      = role,
            voice_id  = voice_for_role[role],
            speed     = cfg["speed"],
            vol       = cfg["vol"],
            pitch     = cfg["pitch"],
            output_path = mp3_path,
            model     = model,
        )

        pause_ms = cfg["pause_ms"]
        seg_files = (mp3_path, pause_ms)
        segment_files.append(seg_files)

        # Record for SRT
        start_ms = cumulative_ms
        end_ms   = cumulative_ms + int(duration * 1000)
        cumulative_ms = end_ms + pause_ms

        item["start_ms"] = start_ms
        item["end_ms"]   = end_ms
        item["seg_path"] = str(mp3_path)

        print(f"      [{role}] {duration:.2f}s + {pause_ms}ms pause")

    # ── Build master audio ─────────────────────────────────────────────────
    print(f"\n[5/6] Building master audio...")
    output_mp3 = OUTPUT_DIR / f"episode_{episode}_master.mp3"
    output_wav = OUTPUT_DIR / f"episode_{episode}_master.wav" if output_wav_enabled else None
    build_master_audio(
        segments   = [(p, m) for p, m in segment_files],
        output_mp3 = output_mp3,
        output_wav = output_wav,
    )

    # Get final duration
    final_duration = get_audio_duration(output_mp3)
    print(f"    Master MP3: {output_mp3} ({final_duration:.2f}s)")
    if not output_mp3_enabled and output_mp3.exists():
        output_mp3.unlink()

    # ── Generate SRT & transcript ──────────────────────────────────────────
    print(f"\n[6/6] Generating SRT and transcript...")

    # SRT
    srt_path = OUTPUT_DIR / f"episode_{episode}.srt"
    if output_srt_enabled:
        generate_srt(parsed_lines, srt_path)
        print(f"    SRT: {srt_path}")
    elif srt_path.exists():
        srt_path.unlink()

    # Transcript
    transcript_path = OUTPUT_DIR / f"episode_{episode}_transcript.txt"
    if output_txt_enabled:
        with transcript_path.open("w", encoding="utf-8") as f:
            for item in parsed_lines:
                f.write(f"[{item['role']}] {item['text']}\n")
        print(f"    Transcript: {transcript_path}")
    elif transcript_path.exists():
        transcript_path.unlink()

    # Metadata
    metadata_path = OUTPUT_DIR / f"episode_{episode}_metadata.json"
    metadata = {
        "episode":          episode,
        "topic_summary":    build_topic_summary(parsed_lines),
        "api_model_used":   model,
        "model_test":       model,
        "model_production": model,
        "sample_rate":      SAMPLE_RATE,
        "audio_channel":   AUDIO_CHANNEL,
        "bitrate":          MP3_BITRATE,
        "final_duration_s": round(final_duration, 2),
        "outputs_selected": {
            "mp3": output_mp3_enabled,
            "wav": output_wav_enabled,
            "srt": output_srt_enabled,
            "txt": output_txt_enabled,
        },
        "roles": {
            role: {
                "voice_id":           voice_for_role[role],
                "voice_id_preferred": ROLES[role]["voice_id"],
                "fallback_voice_ids": ROLES[role]["fallback_voice_ids"],
                "speed":              ROLES[role]["speed"],
                "vol":                ROLES[role]["vol"],
                "pitch":              ROLES[role]["pitch"],
                "pause_ms":           ROLES[role]["pause_ms"],
                "style":              ROLES[role]["style"],
                "voice_id_source":    (
                    "account_voice_list"
                    if voice_for_role[role] in available_voices
                    else "preferred_fallback"
                ),
            }
            for role in VALID_ROLES
        },
        "api_model_used":   model,
        "output_files": {
            "master_mp3":    str(output_mp3) if output_mp3_enabled else None,
            "master_wav":    str(output_wav) if output_wav_enabled else None,
            "srt":           str(srt_path) if output_srt_enabled else None,
            "transcript":    str(transcript_path) if output_txt_enabled else None,
            "metadata_json": str(metadata_path),
        },
        "segments": [
            {
                "index":   i + 1,
                "role":    item["role"],
                "text":    item["text"],
                "file":    item["seg_path"],
                "start_ms": item["start_ms"],
                "end_ms":   item["end_ms"],
            }
            for i, item in enumerate(parsed_lines)
        ],
    }
    metadata_path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"    Metadata: {metadata_path}")

    print(f"\n{'='*60}")
    print(f"  DONE — Episode {episode} generated successfully!")
    print(f"{'='*60}")
    print(f"\n  Master files:")
    if output_mp3_enabled:
        print(f"    MP3  → {output_mp3}")
    if output_wav_enabled:
        print(f"    WAV  → {output_wav}")
    if output_srt_enabled:
        print(f"    SRT  → {srt_path}")
    print(f"\n{'='*60}\n")

def list_all_voices():
    data = check_api_health()
    voices = data.get("data", {}).get("voices", []) or data.get("voices", [])
    for voice in voices:
        if isinstance(voice, dict):
            print(voice.get("voice_id", voice))
        else:
            print(voice)

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Family English Studio Audio Generator")
    parser.add_argument("episode", nargs="?", default="001", help="Episode number (default: 001)")
    parser.add_argument("--list-voices", action="store_true", help="List all available voices and exit")
    args = parser.parse_args()

    if args.list_voices:
        list_all_voices()
        sys.exit(0)

    try:
        main(args.episode)
    except FileNotFoundError as e:
        print(f"\n[ERROR] {e}")
        sys.exit(1)
    except RuntimeError as e:
        print(f"\n[ERROR] {e}")
        sys.exit(1)
    except Exception as e:
        print(f"\n[UNEXPECTED ERROR] {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
