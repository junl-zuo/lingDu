@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 灵读（LingDu）本地预览与局域网 Wi-Fi 传书服务...
echo 启动完成后将自动在浏览器中打开页面，请保持本窗口开启。
start "灵读-WiFi传书服务" /min cmd /c "node server/wifi-transfer.mjs"
pnpm exec vite --host --open
pause
