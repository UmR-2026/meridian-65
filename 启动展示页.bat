@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 MERIDIAN 65 机械键盘 3D 展示页...
start "" "http://127.0.0.1:4173"
npm run preview
pause
