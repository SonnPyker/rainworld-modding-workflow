@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Rain World Arena Studio

set "ROOT=%~dp0"
set "APP_DIR=%ROOT%apps\arena-studio"
set "PORT=4174"
set "URL=http://127.0.0.1:%PORT%"

cd /d "%ROOT%"

where node >nul 2>nul
if errorlevel 1 (
    echo [LOI] Khong tim thay Node.js trong PATH. Vui long cai Node.js ^>= 22.
    pause
    exit /b 1
)

if not exist "%APP_DIR%\node_modules" (
    echo [1/2] Dang cai dependencies cho Rain World Arena Studio...
    call npm --prefix "%APP_DIR%" install
    if errorlevel 1 (
        echo [LOI] Cai dependencies that bai.
        pause
        exit /b 1
    )
)

if not exist "%APP_DIR%\dist\server\index.js" goto :build_app
if not exist "%APP_DIR%\dist\client\index.html" goto :build_app
goto :check_running

:build_app
echo [2/2] Dang build Rain World Arena Studio...
call npm --prefix "%APP_DIR%" run build
if errorlevel 1 (
    echo [LOI] Build that bai.
    pause
    exit /b 1
)

:check_running
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 '%URL%/api/health'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if not errorlevel 1 (
    echo Rain World Arena Studio dang chay san tai %URL%
    echo Dang mo trinh duyet...
    start "" "%URL%"
    exit /b 0
)

set "ROOM_FILE=%~1"
if not defined ROOM_FILE (
    if exist "%ROOT%my-mods\skyward-reliquary\work\skyward_reliquary.txt" (
        set "ROOM_FILE=%ROOT%my-mods\skyward-reliquary\work\skyward_reliquary.txt"
    )
)

echo ========================================================
echo   Rain World Arena Studio
echo   URL : %URL%
if defined ROOM_FILE echo   Room: %ROOM_FILE%
echo   Nhan Ctrl+C hoac dong cua so nay de tat server.
echo ========================================================

start "" /b powershell -NoProfile -Command "for ($i = 0; $i -lt 40; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 '%URL%/api/health'; if ($r.StatusCode -eq 200) { Start-Process '%URL%'; break } } catch {}; Start-Sleep -Milliseconds 250 }"

if defined ROOM_FILE (
    node "%APP_DIR%\dist\server\index.js" --port %PORT% --host 127.0.0.1 --room "%ROOM_FILE%"
) else (
    node "%APP_DIR%\dist\server\index.js" --port %PORT% --host 127.0.0.1
)

if errorlevel 1 (
    echo.
    echo [LOI] Server da dung voi ma loi %ERRORLEVEL%.
    pause
)

endlocal
