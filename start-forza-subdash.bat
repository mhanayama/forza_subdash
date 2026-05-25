@echo off
setlocal

cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found.
  echo Installing Node.js LTS with winget...

  where winget >nul 2>nul
  if errorlevel 1 (
    echo winget was not found. Please install Node.js LTS manually:
    echo https://nodejs.org/
    pause
    exit /b 1
  )

  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  if errorlevel 1 (
    echo Failed to install Node.js LTS with winget.
    pause
    exit /b 1
  )

  set "PATH=%ProgramFiles%\nodejs;%APPDATA%\npm;%PATH%"

  where npm >nul 2>nul
  if errorlevel 1 (
    echo Node.js was installed, but npm is still not available in this shell.
    echo Close this window and run start-forza-subdash.bat again.
    pause
    exit /b 1
  )
)

if not exist "node_modules" (
  echo Dependencies are not installed.
  echo Running npm install...
  npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

npm run dev
