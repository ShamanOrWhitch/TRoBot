@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Нужен Node.js 20 или новее: https://nodejs.org & pause & exit /b 1)
start "" http://127.0.0.1:8377
node server.mjs
pause
