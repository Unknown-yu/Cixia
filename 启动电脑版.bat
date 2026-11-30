@echo off
chcp 65001 >nul
title CiXia - Vocab
cd /d "%~dp0"
rem --- find node: PATH first, then the portable copy on E: ---
where node >nul 2>nul
if errorlevel 1 (
  if exist "E:\DevTools\nodejs\node.exe" set "PATH=E:\DevTools\nodejs;%PATH%"
)

rem --- already running? health check first ---
curl -s -m 2 -o nul http://127.0.0.1:5178/api/health
if not errorlevel 1 (
  echo CiXia is already running. Opening http://127.0.0.1:5178
  start "" "http://127.0.0.1:5178"
  exit /b 0
)

netstat -ano | findstr /C:":5178 " | findstr /C:"LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo [WARN] Port 5178 is used by another program, not CiXia.
  echo        Close that program or reboot, then run this file again.
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install Node.js 18+ and make sure "node" is in PATH.
  pause
  exit /b 1
)

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 1500; Start-Process 'http://127.0.0.1:5178'"
echo.
echo   CiXia  -  http://127.0.0.1:5178
echo   Keep this window open. Close it to stop the server.
echo.
node server.mjs
echo.
echo   Server stopped. Press any key to close.
pause >nul
