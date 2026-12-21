# WebWatch Quiet Background Launcher
# Starts NestJS backend and Vite frontend silently (no terminal windows),
# writes logs to ./logs/, prevents duplicate launches, waits until both
# services are ready, and opens http://localhost:5173 in the default browser.

$ErrorActionPreference = "Stop"

$ProjectRoot  = $PSScriptRoot
$BackendDir   = Join-Path $ProjectRoot "backend"
$FrontendDir  = Join-Path $ProjectRoot "frontend"
$LogsDir      = Join-Path $ProjectRoot "logs"
$LauncherLog  = Join-Path $LogsDir "launcher.log"
$PidsFile     = Join-Path $LogsDir "pids.json"

$BackendHealthUrl = "http://localhost:3000/health"
$FrontendUrl      = "http://localhost:5173"

if (-not (Test-Path $LogsDir)) {
  New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
}

function Write-Log([string]$Message) {
  $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
  Add-Content -Path $LauncherLog -Value "[$ts] $Message"
}

function Show-ErrorPopup([string]$Message) {
  try {
    $wshell = New-Object -ComObject WScript.Shell
    $wshell.Popup($Message, 0, "WebWatch Launcher Error", 16) | Out-Null
  } catch {
    # Ignore popup error in non-interactive sessions
  }
}

function Test-HttpReady([string]$Url) {
  try {
    $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
    return ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500)
  } catch {
    return $false
  }
}

Write-Log "=== Quiet launcher invoked from $ProjectRoot ==="

if (-not (Test-Path (Join-Path $BackendDir "package.json")) -or -not (Test-Path (Join-Path $FrontendDir "package.json"))) {
  $msg = "WebWatch backend or frontend folder is missing under $ProjectRoot."
  Write-Log "ERROR: $msg"
  Show-ErrorPopup $msg
  exit 1
}

$backendReady  = Test-HttpReady $BackendHealthUrl
$frontendReady = Test-HttpReady $FrontendUrl

if ($backendReady -and $frontendReady) {
  Write-Log "WebWatch is already running (backend :3000 and frontend :5173). Opening browser without duplicate launch."
  Start-Process $FrontendUrl
  exit 0
}

# Load existing PID tracking if one service is already running
$pidState = @{
  backendPid  = $null
  frontendPid = $null
  startedAt   = (Get-Date).ToString("o")
}
if (Test-Path $PidsFile) {
  try {
    $existing = Get-Content -Path $PidsFile -Raw | ConvertFrom-Json
    if ($existing.backendPid)  { $pidState.backendPid  = $existing.backendPid }
    if ($existing.frontendPid) { $pidState.frontendPid = $existing.frontendPid }
  } catch {}
}

$backendOutLog  = Join-Path $LogsDir "backend.log"
$backendErrLog  = Join-Path $LogsDir "backend.err.log"
$frontendOutLog = Join-Path $LogsDir "frontend.log"
$frontendErrLog = Join-Path $LogsDir "frontend.err.log"

if (-not $backendReady) {
  Write-Log "Starting NestJS backend silently (logs -> logs\backend.log)..."
  $backendProc = Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "npm run start:dev" `
    -WorkingDirectory $BackendDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $backendOutLog `
    -RedirectStandardError $backendErrLog `
    -PassThru
  $pidState.backendPid = $backendProc.Id
  Write-Log "Backend process started (PID: $($backendProc.Id))."
} else {
  Write-Log "Backend is already running on :3000; skipping duplicate backend start."
}

if (-not $frontendReady) {
  Write-Log "Starting Vite frontend silently (logs -> logs\frontend.log)..."
  $frontendProc = Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "npm run dev" `
    -WorkingDirectory $FrontendDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $frontendOutLog `
    -RedirectStandardError $frontendErrLog `
    -PassThru
  $pidState.frontendPid = $frontendProc.Id
  Write-Log "Frontend process started (PID: $($frontendProc.Id))."
} else {
  Write-Log "Frontend is already running on :5173; skipping duplicate frontend start."
}

$pidState.startedAt = (Get-Date).ToString("o")
$pidState | ConvertTo-Json | Set-Content -Path $PidsFile -Encoding UTF8

# Wait up to 60 seconds for BOTH backend and frontend to become ready
$maxSeconds = 60
for ($i = 0; $i -lt $maxSeconds; $i++) {
  if (-not $backendReady)  { $backendReady  = Test-HttpReady $BackendHealthUrl }
  if (-not $frontendReady) { $frontendReady = Test-HttpReady $FrontendUrl }
  if ($backendReady -and $frontendReady) { break }
  Start-Sleep -Seconds 1
}

if ($backendReady -and $frontendReady) {
  Write-Log "Both backend (:3000) and frontend (:5173) are ready. Opening $FrontendUrl."
  Start-Process $FrontendUrl
  exit 0
}

$missing = @()
if (-not $backendReady)  { $missing += "Backend (http://localhost:3000/health)" }
if (-not $frontendReady) { $missing += "Frontend (http://localhost:5173)" }

$errMsg = "WebWatch failed to start within ${maxSeconds}s: $($missing -join ', '). Check log files in:`n$LogsDir"
Write-Log "ERROR: $errMsg"
Show-ErrorPopup $errMsg
exit 1
