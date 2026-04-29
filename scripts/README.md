# Family English Channel — Audio Generator

Multi-character English audio generation pipeline using MiniMax Speech API.

## Requirements

- Python 3.9+
- ffmpeg (`brew install ffmpeg` on macOS)
- MiniMax API account with `speech-2.8-turbo` / `speech-2.8-hd` access

## Setup

### 1. Set environment variables

```bash
export MINIMAX_API_KEY="your_api_key_here"
export MINIMAX_GROUP_ID="your_group_id_here"
```

Add these to your shell profile (`~/.zshrc`, `~/.bashrc`) so they persist.

### 2. Create your script

Write your episode script in:

```
family_english_audio/input/episode_001_script.txt
```

Format: `Role: text` — one line per utterance.

```
Mom: Hello, everyone. Welcome to Family English Channel.
Dyson: Hi, everyone. My name is Dyson.
Dane: Hi! I am Dane.
```

Valid roles: `Mom`, `Dyson`, `Dane`. Unknown roles are skipped.

### 3. Generate audio

```bash
cd family_english_audio/scripts
python3 generate_audio.py 001
```

For HD quality (slower, higher cost):

```bash
python3 generate_audio.py 001 --hd
```

## Output Files

All output is written to `family_english_audio/output/`:

| File | Description |
|------|-------------|
| `episode_001_master.mp3` | Concatenated MP3, ready for CapCut/剪映 |
| `episode_001_master.wav` | WAV version for audio editing |
| `episode_001.srt` | Auto-generated subtitles with timestamps |
| `episode_001_transcript.txt` | Plain text script |
| `episode_001_metadata.json` | Full generation metadata |

Individual segments go to `family_english_audio/segments/`.

## Default Voice Configuration

| Role | Voice ID | Speed | Pitch | Pause |
|------|----------|-------|-------|-------|
| Mom | English_CalmWoman | 0.93 | 0 | 300ms |
| Dyson | English_Strong-WilledBoy | 0.96 | 0 | 280ms |
| Dane | English_Strong-WilledBoy | 0.86 | +2 | 350ms |

The script auto-detects available voices on your account. If a voice is not available, it falls back automatically (see `fallback_voice_ids` in the script).

## Directory Structure

```
family_english_audio/
├── input/
│   └── episode_001_script.txt   ← your script here
├── output/
│   ├── episode_001_master.mp3
│   ├── episode_001_master.wav
│   ├── episode_001.srt
│   ├── episode_001_transcript.txt
│   └── episode_001_metadata.json
├── segments/                      ← individual clips
│   ├── 001_Mom.mp3
│   ├── 002_Dyson.mp3
│   └── 003_Dane.mp3
└── scripts/
    ├── generate_audio.py
    ├── requirements.txt
    └── README.md
```

## Compliance Notes

- **Do not** clone real people's voices (Mr. English Channel, real children, celebrities, etc.)
- **Do not** copy scripts or audio from YouTube or other creators
- Use only MiniMax system voices or voices you have licensed
- API key must come from environment variable `MINIMAX_API_KEY` — never hardcode it

## Troubleshooting

### "No such file or directory: input/episode_001_script.txt"
Make sure you created the script file in the `input/` folder. Check the exact filename matches `episode_001_script.txt`.

### "API health check failed"
- Verify `MINIMAX_API_KEY` and `MINIMAX_GROUP_ID` are correct
- Make sure your MiniMax account has TTS quota

### Wrong voice / voice not found
The script automatically falls back to `English_Serious-Professional` (Mom) or `English_CheerfulBoy` (Dyson) if the preferred voice is not on your account. Check `episode_001_metadata.json` to see which voice was actually used.

### Audio is too quiet / too loud
Adjust `vol` in the `ROLES` dict in `generate_audio.py`. Default is `1.0`.
