@echo off
title Online Transport Service
cd /d "%~dp0"
echo ============================================
echo   Online Transport Service - starting...
echo ============================================
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org then run START.bat again.
  pause
  exit /b 1
)
if not exist backend\node_modules (
  echo Installing backend packages, first time only...
  pushd backend && call npm install && popd
)
if not exist frontend\node_modules (
  echo Installing frontend packages, first time only...
  pushd frontend && call npm install && popd
)
echo Starting backend on http://localhost:5000
start "Transport Backend" cmd /k "cd /d %~dp0backend && node server.js"
timeout /t 2 /nobreak >nul
echo Starting website on http://localhost:5176
start "Transport Website" cmd /k "cd /d %~dp0frontend && npm run dev"
timeout /t 4 /nobreak >nul
start http://localhost:5176
echo.
echo Website: http://localhost:5176
echo Admin login password (local only): admin123
echo Close the two black windows to stop the project.
pause
