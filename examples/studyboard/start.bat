@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo StudyBoard needs Node.js 18 or newer. Install it from https://nodejs.org/
  pause
  exit /b 1
)
node launch.js
if errorlevel 1 pause
