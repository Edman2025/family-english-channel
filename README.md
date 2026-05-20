# Family English Studio

亲子英语工坊是一套本地优先的 AI 内容创作工具，支持剧本生成、多人/单人口播音频生成、音乐、图片、文案提取，以及 VoxCPM 本地音色复刻。

## 功能

- Electron 桌面端与本地 Web 运行模式
- MiniMax / 中转站 API 配置与能力测试
- 多语言剧本生成，支持 1-6 人动态角色
- 动态角色音色配置，生成 MP3 / WAV / SRT / transcript
- 背景音乐、儿歌、图片素材生成
- 本地音视频文案提取
- VoxCPM 本地音色复刻，可自定义音色 ID

## 开发运行

```bash
npm install
npm start
```

本地 Web 模式：

```bash
npm run web
```

## 打包

```bash
npm run build
```

生成文件会输出到 `dist/`，该目录不会提交到仓库。

## 本地数据

生成的音频、图片、音乐、临时文件、API 配置和本地音色数据不会提交到仓库。开发时请使用应用内设置页配置 API 密钥。

## Python 依赖

音频生成依赖本机 `ffmpeg` / `ffprobe`。文案提取与 VoxCPM 音色复刻会按功能需要使用 Python 包，例如 `faster-whisper`、`voxcpm`、`torch`、`torchaudio`、`soundfile`。

## 部署

部署说明见 `WEB_DEPLOY.md` 和 `deploy/`。
