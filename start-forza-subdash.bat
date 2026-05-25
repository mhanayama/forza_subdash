@echo off
setlocal

cd /d "%~dp0"

if not exist "node_modules" (
  echo Dependencies are not installed.
  echo Run: npm install
  pause
  exit /b 1
)

npm run dev
