#!/usr/bin/env python3
"""
Family English Channel — Audio Generator
Uses MiniMax Speech API to generate multi-character English audio.

Usage:
    python3 generate_audio.py [episode_number]
    python3 generate_audio.py 001

Environment:
    MINIMAX_API_KEY  — MiniMax API key (required)
    MINIMAX_GROUP_ID — MiniMax Group ID (required)
"""

import os
import sys
import re
import json
import time
import subprocess
import shutil
from pathlib import Path
from datetime import datetime, timezone

# ── Project root ────────────────────────────────────────────────────────────
PROJECT_ROOT = Path(__file__).resolve().parent.parent
SCRIPT_DIR   = Path(__file__).resolve().parent
INPUT_DIR    = PROJECT_ROOT / "input"
OUTPUT_DIR   = PROJECT_ROOT / "output"
SEGMENTS_DIR = PROJECT_ROOT / "segments"

# ── API config ───────────────────────────────────────────────────────────────
BASE_URL     = "https://api.minimaxi.com/v1"
T2A_ENDPOINT = f"{BASE_URL}/t2a_v2"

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

# ── ─────────────────────────────────────────────────────────────────────────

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

    group_id = get_env("MINIMAX_GROUP_ID")
    url = f"{BASE_URL}/voice?group_id={group_id}"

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
    print(f"    Generating: [{role}] {text[:50]}{'...' if len(text)>50 else ''}")
    audio_bytes = call_t2a(text, voice_id, speed, vol, pitch, model)
    output_path.write_bytes(audio_bytes)
    # Get duration via ffprobe
    duration = get_audio_duration(output_path)
    return duration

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

def build_master_audio(segments: list, output_mp3: Path, output_wav: Path):
    """Concatenate segment MP3s into a single file with silence gaps."""
    import tempfile

    # segments: list of (audio_path, pause_ms)
    concat_list = []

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

    # Convert to WAV
    subprocess.run([
        "ffmpeg", "-y", "-i", str(output_mp3),
        "-acodec", "pcm_s16le",
        "-ar", str(SAMPLE_RATE),
        "-ac", str(AUDIO_CHANNEL),
        str(output_wav),
    ], capture_output=True, check=True)

    # Cleanup
    os.unlink(list_path)
    for p in concat_list:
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
        # Match "Role: text"
        m = re.match(r'^(' + '|'.join(VALID_ROLES) + r')\s*:\s*(.+)', stripped, re.IGNORECASE)
        if not m:
            print(f"[WARN] Line {i} skipped — could not parse role: {stripped[:60]}")
            continue
        role = m.group(1)
        text = m.group(2).strip()
        # Capitalize role for consistency
        role = role.capitalize()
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

def main():
    episode = sys.argv[1] if len(sys.argv) > 1 else "001"
    episode = episode.zfill(3)

    print(f"\n{'='*60}")
    print(f"  Family English Channel — Episode {episode}")
    print(f"{'='*60}\n")

    # ── Check API ──────────────────────────────────────────────────────────
    print("[1/6] Checking API credentials and fetching voice list...")
    api_key  = get_env("MINIMAX_API_KEY")
    group_id = get_env("MINIMAX_GROUP_ID")
    if not api_key or not group_id:
        raise RuntimeError("Both MINIMAX_API_KEY and MINIMAX_GROUP_ID must be set.")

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
    print(f"\n[4/6] Generating audio segments (speech-2.8-hd)...\n")
    segment_files = []   # list of (path, pause_ms, seg_info_for_srt)
    seg_index = 0
    cumulative_ms = 0
    # Reserve first pause
    first = True

    for item in parsed_lines:
        role = item["role"]
        text = item["text"]
        cfg  = ROLES[role]
        seg_index += 1

        # Prefix: 001_Mom, 002_Dyson, etc.
        prefix = f"{seg_index:03d}_{role}"
        mp3_path = SEGMENTS_DIR / f"{prefix}.mp3"

        duration = generate_segment(
            text      = text,
            role      = role,
            voice_id  = voice_for_role[role],
            speed     = cfg["speed"],
            vol       = cfg["vol"],
            pitch     = cfg["pitch"],
            output_path = mp3_path,
            model     = "speech-2.8-hd",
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
    output_wav = OUTPUT_DIR / f"episode_{episode}_master.wav"
    build_master_audio(
        segments   = [(p, m) for p, m in segment_files],
        output_mp3 = output_mp3,
        output_wav = output_wav,
    )

    # Get final duration
    final_duration = get_audio_duration(output_mp3)
    print(f"    Master MP3: {output_mp3} ({final_duration:.2f}s)")

    # ── Generate SRT & transcript ──────────────────────────────────────────
    print(f"\n[6/6] Generating SRT and transcript...")

    # SRT
    srt_path = OUTPUT_DIR / f"episode_{episode}.srt"
    generate_srt(parsed_lines, srt_path)
    print(f"    SRT: {srt_path}")

    # Transcript
    transcript_path = OUTPUT_DIR / f"episode_{episode}_transcript.txt"
    with transcript_path.open("w", encoding="utf-8") as f:
        for item in parsed_lines:
            f.write(f"[{item['role']}] {item['text']}\n")
    print(f"    Transcript: {transcript_path}")

    # Metadata
    metadata_path = OUTPUT_DIR / f"episode_{episode}_metadata.json"
    metadata = {
        "episode":          episode,
        "api_model_used":   "speech-2.8-hd",
        "model_test":       "speech-2.8-hd",
        "model_production": "speech-2.8-hd",
        "sample_rate":      SAMPLE_RATE,
        "audio_channel":   AUDIO_CHANNEL,
        "bitrate":          MP3_BITRATE,
        "final_duration_s": round(final_duration, 2),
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
        "api_model_used":   "speech-2.8-hd",
        "output_files": {
            "master_mp3":    str(output_mp3),
            "master_wav":    str(output_wav),
            "srt":           str(srt_path),
            "transcript":    str(transcript_path),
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
    print(f"    MP3  → {output_mp3}")
    print(f"    WAV  → {output_wav}")
    print(f"    SRT  → {srt_path}")
    print(f"\n  To generate HD version (speech-2.8-hd), run:")
    print(f"    python3 generate_audio.py {episode} --hd")
    print(f"\n{'='*60}\n")

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Family English Channel Audio Generator")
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
