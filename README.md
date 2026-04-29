# Family English Channel — AI Podcast Generator

MiniMax Speech API 驱动的多角色英文播客音频生成器。

## 功能

- 🎙️ 支持多角色：Mom、Dyson（10岁）、Dane（3岁）
- 🔊 MiniMax `speech-2.8-hd` 高清语音合成
- ⏱️ 自动插入角色停顿（ Mom 300ms、Dyson 280ms、Dane 350ms）
- 📝 自动生成 MP3 + WAV + SRT 字幕 + 文本记录 + 元数据
- 🧒 选用儿童音色：`clever_boy`（Dyson）、`cute_boy`（Dane）
- 🔁 零外部依赖（仅需 Python + FFmpeg）

## 目录结构

```
family-english-channel/
├── scripts/
│   ├── generate_audio.py      # 主生成脚本
│   └── requirements.txt
├── input/                     # 放置剧本文件
│   └── episode_001_script.txt
├── output/                    # 生成的文件
│   ├── episode_001_master.mp3
│   ├── episode_001_master.wav
│   ├── episode_001.srt
│   └── ...
└── .github/workflows/         # GitHub Actions（可选）
```

## 快速开始

### 1. 安装依赖

```bash
pip install -r scripts/requirements.txt
brew install ffmpeg   # macOS
# Ubuntu: sudo apt install ffmpeg
```

### 2. 配置环境变量

```bash
export MINIMAX_API_KEY="your_api_key_here"
export MINIMAX_GROUP_ID="your_group_id_here"
```

### 3. 创建剧本

编辑 `input/episode_001_script.txt`：

```
Mom: Hello, everyone. Welcome to Family English Channel.
Dyson: Hi, everyone. My name is Dyson.
Dane: Hi! I am Dane.
Mom: Today, we are sitting on the sofa.
Dyson: We have microphones today.
Dane: I talk!
```

格式：`角色名: 台词`（角色名必须为 Mom、Dyson、Dane 其一）

### 4. 生成音频

```bash
python3 scripts/generate_audio.py 001
```

输出：
- `output/episode_001_master.mp3`
- `output/episode_001_master.wav`
- `output/episode_001.srt`
- `output/episode_001_transcript.txt`
- `output/episode_001_metadata.json`

## 角色音色配置

| 角色 | 音色 ID | 速度 | 停顿时长 |
|------|---------|------|---------|
| Mom | `English_Graceful_Lady` | 0.93x | 300ms |
| Dyson（10岁） | `clever_boy` | 0.96x | 280ms |
| Dane（3岁） | `cute_boy` | 0.86x | 350ms |

如需更换音色，修改 `scripts/generate_audio.py` 中的 `ROLES` 配置。

## GitHub Actions 自动生成

推送剧本到 `input/` 目录并打 tag，即可自动触发音频生成：

```bash
git add input/episode_001_script.txt
git commit -m "Episode 001 script"
git tag episode-001
git push origin main --tags
```

需要先在 GitHub 仓库设置 `MINIMAX_API_KEY` 和 `MINIMAX_GROUP_ID` Secrets。

## 可用英文音色列表

```bash
python3 scripts/generate_audio.py --list-voices
```

## License

MIT
