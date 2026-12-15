@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title Kast-Pack v1.0.0

cd /d "%~dp0"

set "PORT=3000"
set "NODE_ENV=production"
set "NODE_VERSION=22.14.0"
set "NODE_EXE="
set "NPM_CMD="

echo ==================================================
echo   Kast-Pack v1.0.0 - Minecraft Modpack Manager
echo ==================================================
echo.

if exist "%~dp0runtime\node.exe" (
  set "NODE_EXE=%~dp0runtime\node.exe"
  set "NPM_CMD=%~dp0runtime\npm.cmd"
  set "PATH=%~dp0runtime;%PATH%"
) else if exist "%~dp0.runtime\node.exe" (
  set "NODE_EXE=%~dp0.runtime\node.exe"
  set "NPM_CMD=%~dp0.runtime\npm.cmd"
  set "PATH=%~dp0.runtime;%PATH%"
) else (
  where node >nul 2>nul
  if !errorlevel! equ 0 (
    for /f "delims=" %%I in ('where node') do (
      if not defined NODE_EXE set "NODE_EXE=%%I"
    )
    for /f "delims=" %%I in ('where npm.cmd 2^>nul') do (
      if not defined NPM_CMD set "NPM_CMD=%%I"
    )
  )
)

if not defined NODE_EXE (
  echo [1/3] Node.js ne nayden. Skachivaem portativnuyu versiyu Node.js v%NODE_VERSION%...
  echo       Eto nuzhno tolko pri pervom zapuske.
  if not exist "%~dp0.runtime" mkdir "%~dp0.runtime"
  powershell -NoProfile -ExecutionPolicy Bypass -Command ^
    "$ErrorActionPreference = 'Stop';" ^
    "$ProgressPreference = 'SilentlyContinue';" ^
    "$zip = Join-Path '%~dp0.runtime' 'node.zip';" ^
    "$url = 'https://nodejs.org/dist/v%NODE_VERSION%/node-v%NODE_VERSION%-win-x64.zip';" ^
    "Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing;" ^
    "Expand-Archive -Path $zip -DestinationPath '%~dp0.runtime' -Force;" ^
    "$inner = Join-Path '%~dp0.runtime' 'node-v%NODE_VERSION%-win-x64';" ^
    "Get-ChildItem -Path $inner | Move-Item -Destination '%~dp0.runtime' -Force;" ^
    "Remove-Item $inner -Recurse -Force;" ^
    "Remove-Item $zip -Force"
  if !errorlevel! neq 0 (
    echo.
    echo [OSHIBKA] Ne udalos skachat Node.js avtomaticheski.
    echo Proverte internet ili ustanovite Node.js LTS vruchnuyu: https://nodejs.org/
    pause
    exit /b 1
  )
  set "NODE_EXE=%~dp0.runtime\node.exe"
  set "NPM_CMD=%~dp0.runtime\npm.cmd"
  set "PATH=%~dp0.runtime;%PATH%"
)

if not exist "%~dp0node_modules\express\package.json" (
  echo [2/3] Ustanovka zavisimostey ^(tolko pri pervom zapuske^)...
  if not defined NPM_CMD (
    echo [OSHIBKA] npm.cmd ne nayden. Ustanovite Node.js LTS: https://nodejs.org/
    pause
    exit /b 1
  )
  call "%NPM_CMD%" install
  if !errorlevel! neq 0 (
    echo.
    echo [OSHIBKA] Ne udalos ustanovit zavisimosti.
    pause
    exit /b 1
  )
)

if not exist "%~dp0dist\index.html" (
  set "NEED_BUILD=1"
)
if not exist "%~dp0dist-server\server.mjs" (
  set "NEED_BUILD=1"
)
if defined NEED_BUILD (
  echo [3/3] Sborka Kast-Pack dlya lokalnogo zapuska...
  call "%NPM_CMD%" run build:portable
  if !errorlevel! neq 0 (
    echo.
    echo [OSHIBKA] Sborka zavershilas s oshibkoy.
    pause
    exit /b 1
  )
)

echo Zapusk servera na http://localhost:%PORT% ...
echo Brauzer otkroetsya avtomaticheski.
echo Ne zakryvayte eto okno, poka polzuetes programmoy.
echo.

start "" /b powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "for ($i = 0; $i -lt 40; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:%PORT%/api/capabilities' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { Start-Process 'http://localhost:%PORT%'; break } } catch {} Start-Sleep -Milliseconds 500 }"

"%NODE_EXE%" "%~dp0dist-server\server.mjs"
set "EXIT_CODE=!errorlevel!"

if !EXIT_CODE! neq 0 (
  echo.
  echo Server ostanovilsya s kodom !EXIT_CODE!.
  pause
)
exit /b !EXIT_CODE!
