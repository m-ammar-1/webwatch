# Safely stops ONLY the WebWatch backend and frontend processes recorded by
# start-webwatch-quiet.ps1 in logs/pids.json. Never terminates unrelated Node.js processes.

$ErrorActionPreference = "Stop"

$ProjectRoot = $PSScriptRoot
$LogsDir     = Join-Path $ProjectRoot "logs"
$PidsFile    = Join-Path $LogsDir "pids.json"
$LauncherLog = Join-Path $LogsDir "launcher.log"

if (-not (Test-Path $PidsFile)) {
  Write-Output "No WebWatch PID file found at $PidsFile. Nothing to stop."
  exit 0
}

$state = Get-Content -Path $PidsFile -Raw | ConvertFrom-Json
$stopped = 0

foreach ($label in @("backendPid", "frontendPid")) {
  $procId = $state.$label
  if ($procId) {
    $exists = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($exists) {
      & taskkill /PID $procId /T /F | Out-Null
      Write-Output "Stopped $label process tree (PID: $procId)."
      $stopped += 1
    } else {
      Write-Output "$label (PID: $procId) is already stopped."
    }
  }
}

Remove-Item -Path $PidsFile -Force -ErrorAction SilentlyContinue

if (Test-Path $LogsDir) {
  $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
  Add-Content -Path $LauncherLog -Value "[$ts] Stopped WebWatch cleanly ($stopped process tree(s) terminated)."
}
