$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Install Node.js 22.12 or newer first." }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "npm is required." }

Write-Host "==> TalentFlow (React, NestJS, TypeScript) setup" -ForegroundColor Cyan
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw "npm ci failed." }
if (-not (Test-Path "apps/api/.env")) { Copy-Item "apps/api/.env.example" "apps/api/.env" }
if (-not (Test-Path "apps/web/.env.local")) { Copy-Item "apps/web/.env.example" "apps/web/.env.local" }

Write-Host "Set DATABASE_URL, AUTH_SECRET (32+ random characters), and STORAGE_ROOT in apps/api/.env." -ForegroundColor Yellow
Write-Host "Then start the services in separate terminals: npm run dev:api, npm run dev:web, npm run worker -w @talentflow/api, and (from apps/ai-service) python -m uvicorn app.main:app --reload --port 8000."
Write-Host "For Docker, set MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, and AUTH_SECRET, then run docker compose up --build."
