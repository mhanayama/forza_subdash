$ErrorActionPreference = "Stop"

Set-Location -LiteralPath $PSScriptRoot

if (-not (Test-Path -LiteralPath "node_modules")) {
  Write-Host "Dependencies are not installed."
  Write-Host "Run: npm install"
  Read-Host "Press Enter to exit"
  exit 1
}

npm run dev
