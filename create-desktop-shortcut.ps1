# Creates or recreates the WebWatch Desktop Shortcut using the quiet background launcher
# (start-webwatch-quiet.vbs) and the multi-resolution WebWatch .ico icon.
# Run this script anytime if the project folder is moved.

$ErrorActionPreference = "Stop"

$ProjectRoot  = Split-Path -Parent $MyInvocation.MyCommand.Path
$QuietVbsPath = Join-Path $ProjectRoot "start-webwatch-quiet.vbs"
$IconPath     = Join-Path $ProjectRoot "assets\icons\webwatch.ico"
$DesktopPath  = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $DesktopPath "WebWatch.lnk"
$WScriptExe   = Join-Path $env:SystemRoot "System32\wscript.exe"

if (-not (Test-Path $QuietVbsPath)) {
  throw "Quiet launcher not found at $QuietVbsPath"
}
if (-not (Test-Path $IconPath)) {
  throw "Icon not found at $IconPath. Run: node assets/icons/generate-icon.mjs"
}

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $WScriptExe
$Shortcut.Arguments = "//nologo `"$QuietVbsPath`""
$Shortcut.WorkingDirectory = $ProjectRoot
$Shortcut.IconLocation = "$IconPath,0"
$Shortcut.Description = "Launch WebWatch Website & API Monitoring System (Quiet Mode)"
$Shortcut.WindowStyle = 7
$Shortcut.Save()

Write-Output "Created Quiet Desktop shortcut: $ShortcutPath"
Write-Output "  TargetPath:       $($Shortcut.TargetPath)"
Write-Output "  Arguments:        $($Shortcut.Arguments)"
Write-Output "  WorkingDirectory: $($Shortcut.WorkingDirectory)"
Write-Output "  IconLocation:     $($Shortcut.IconLocation)"
