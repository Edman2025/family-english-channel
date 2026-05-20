# 亲子英语工坊网页端部署

## 本地运行

```bash
npm run web
```

默认访问：

```text
http://127.0.0.1:8080
```

可用环境变量覆盖：

```bash
PORT=8090 FEC_DATA_DIR=/tmp/family-english-studio npm run web
```

## 云服务器依赖

Ubuntu/Debian 示例：

```bash
sudo apt update
sudo apt install -y nodejs npm python3 ffmpeg nginx
```

建议使用 Node.js 20+。如果系统仓库版本较旧，请用 NodeSource 或 nvm 安装新版 Node。

## 部署目录

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin familyenglish
sudo mkdir -p /opt/family-english-studio /var/lib/family-english-studio
sudo chown -R familyenglish:familyenglish /opt/family-english-studio /var/lib/family-english-studio
```

把项目上传到：

```text
/opt/family-english-studio
```

安装依赖：

```bash
cd /opt/family-english-studio
npm install --omit=dev
```

如果仍要在服务器上构建 Electron 桌面包，再安装 devDependencies；网页端不需要 Electron。

## 配置环境变量

```bash
cp .env.web.example .env
nano .env
```

至少填写：

```text
MINIMAX_API_KEY=你的密钥
FEC_DATA_DIR=/var/lib/family-english-studio
PORT=8080
```

## systemd

```bash
sudo cp deploy/family-english-studio.service /etc/systemd/system/family-english-studio.service
sudo systemctl daemon-reload
sudo systemctl enable --now family-english-studio
sudo systemctl status family-english-studio
```

查看日志：

```bash
journalctl -u family-english-studio -f
```

## Nginx

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/family-english-studio
sudo ln -s /etc/nginx/sites-available/family-english-studio /etc/nginx/sites-enabled/family-english-studio
sudo nginx -t
sudo systemctl reload nginx
```

把 `deploy/nginx.conf` 里的 `your-domain.com` 改成你的域名。

## HTTPS

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

## 注意

- 网页端 API 密钥保存在服务器，不会下发到浏览器。
- 生成的音频、图片、音乐、视频都保存在 `FEC_DATA_DIR` 下。
- 音频生成仍依赖 `python3`、`ffmpeg`、`ffprobe`。
- 网页端暂未开放“上传音频复刻音色”；桌面端该功能仍可用。
