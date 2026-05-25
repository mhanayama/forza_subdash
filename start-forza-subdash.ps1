$ErrorActionPreference = "Stop"

Set-Location -LiteralPath $PSScriptRoot

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Write-Host "npm was not found."
  Write-Host "Installing Node.js LTS with winget..."

  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Write-Host "winget was not found. Please install Node.js LTS manually:"
    Write-Host "https://nodejs.org/"
    Read-Host "Press Enter to exit"
    exit 1
  }

  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Failed to install Node.js LTS with winget."
    Read-Host "Press Enter to exit"
    exit 1
  }

  $env:PATH = "$env:ProgramFiles\nodejs;$env:APPDATA\npm;$env:PATH"

  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Host "Node.js was installed, but npm is still not available in this shell."
    Write-Host "Close this window and run start-forza-subdash.ps1 again."
    Read-Host "Press Enter to exit"
    exit 1
  }
}

if (-not (Test-Path -LiteralPath "node_modules")) {
  Write-Host "Dependencies are not installed."
  Write-Host "Running npm install..."
  npm install
  if ($LASTEXITCODE -ne 0) {
    Write-Host "npm install failed."
    Read-Host "Press Enter to exit"
    exit 1
  }
}

npm run dev
