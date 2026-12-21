@echo off
setlocal EnableExtensions

:: Resolve project root reliably even if launched from Desktop or another working directory
set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"

set "BACKEND_DIR=%ROOT_DIR%\backend"
set "FRONTEND_DIR=%ROOT_DIR%\frontend"
set "FRONTEND_URL=http://localhost:5173"

echo ========================================================
echo   WebWatch - Starting Backend and Frontend Servers
echo ========================================================
echo.

if not exist "%BACKEND_DIR%\package.json" (
  echo [ERROR] Backend directory not found at "%BACKEND_DIR%"
  pause
  exit /b 1
)

if not exist "%FRONTEND_DIR%\package.json" (
  echo [ERROR] Frontend directory not found at "%FRONTEND_DIR%"
  pause
  exit /b 1
)

echo [1/3] Starting NestJS Backend in a separate window...
start "WebWatch Backend" /D "%BACKEND_DIR%" cmd /k "npm run start:dev"

echo [2/3] Starting React + Vite Frontend in a separate window...
start "WebWatch Frontend" /D "%FRONTEND_DIR%" cmd /k "npm run dev"

echo [3/3] Waiting for frontend server at %FRONTEND_URL% to be ready...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ready = $false; " ^
  "for ($i = 0; $i -lt 45; $i++) { " ^
  "  try { " ^
  "    $resp = Invoke-WebRequest -Uri '%FRONTEND_URL%' -UseBasicParsing -TimeoutSec 2; " ^
  "    if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500) { $ready = $true; break } " ^
  "  } catch {} " ^
  "  Start-Sleep -Seconds 1 " ^
  "} " ^
  "if (-not $ready) { exit 1 }"

if errorlevel 1 (
  echo.
  echo [WARN] Frontend did not respond on port 5173 within 45 seconds.
  echo Check the "WebWatch Frontend" window for details, then open %FRONTEND_URL% manually.
  exit /b 1
)

echo Frontend is ready! Opening %FRONTEND_URL% in your default browser...
start "" "%FRONTEND_URL%"

echo.
echo WebWatch is running in the separate Backend and Frontend windows.
endlocal
exit /b 0
