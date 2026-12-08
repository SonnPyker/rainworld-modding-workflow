@echo off
setlocal EnableExtensions
title Rain World Creature Studio

cd /d "%~dp0"

set "MODE=prod"
if /i "%~1"=="dev" set "MODE=dev"
if /i "%~1"=="--dev" set "MODE=dev"
if /i "%~1"=="/dev" set "MODE=dev"
if /i "%~1"=="-h" goto :usage
if /i "%~1"=="--help" goto :usage
if /i "%~1"=="/?" goto :usage
if /i "%~1"=="--check" set "MODE=check"

echo ============================================================
echo   Rain World Creature Studio (v1.11.8 / Watcher + Fisobs)
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was not found on PATH.
    echo         Install Node.js 22+ from https://nodejs.org/ and try again.
    goto :fail
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] npm was not found on PATH.
    echo         Reinstall Node.js 22+ ^(which includes npm^) and try again.
    goto :fail
)

if "%MODE%"=="check" (
    for /f "delims=" %%V in ('node -v') do echo [OK] Node.js %%V
    for /f "delims=" %%V in ('call npm -v') do echo [OK] npm %%V
    if exist "node_modules\" (echo [OK] node_modules present) else (echo [INFO] node_modules missing - will auto-install)
    if exist "dist\server\index.js" (echo [OK] dist\server\index.js present) else (echo [INFO] dist\server\index.js missing - will auto-build)
    if exist "dist\client\index.html" (echo [OK] dist\client\index.html present) else (echo [INFO] dist\client\index.html missing - will auto-build)
    call :check_port 4176
    if errorlevel 1 (echo [INFO] Port 127.0.0.1:4176 is free) else (echo [INFO] Port 127.0.0.1:4176 is already listening)
    call :check_port 5175
    if errorlevel 1 (echo [INFO] Port 127.0.0.1:5175 is free) else (echo [INFO] Port 127.0.0.1:5175 is already listening)
    exit /b 0
)

if not exist "node_modules\" (
    echo [SETUP] Installing dependencies ^(first-time setup^)...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed. See output above.
        goto :fail
    )
    echo.
)

if "%MODE%"=="dev" goto :run_dev

set "NEED_BUILD=0"
if not exist "dist\server\index.js" set "NEED_BUILD=1"
if not exist "dist\client\index.html" set "NEED_BUILD=1"
if "%NEED_BUILD%"=="1" (
    echo [BUILD] Building Rain World Creature Studio ^(client + server^)...
    call npm run build
    if errorlevel 1 (
        echo [ERROR] npm run build failed. See output above.
        goto :fail
    )
    echo.
)

call :check_port 4176
if not errorlevel 1 (
    echo [INFO] Rain World Creature Studio is already running at http://127.0.0.1:4176
    echo        Opening http://127.0.0.1:4176 in your default browser...
    start "" "http://127.0.0.1:4176"
    echo.
    pause
    exit /b 0
)

echo [START] Launching production server at http://127.0.0.1:4176
echo         Press Ctrl+C in this window to stop the server.
echo.
start "" /b cmd /c "(timeout /t 2 /nobreak >nul 2>&1 || ping -n 3 127.0.0.1 >nul) & start http://127.0.0.1:4176"
node "dist\server\index.js"
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] Server exited with code %EXIT_CODE%.
    goto :fail
)
exit /b 0

:run_dev
call :check_port 5175
if not errorlevel 1 (
    echo [INFO] Rain World Creature Studio dev client is already running at http://127.0.0.1:5175
    echo        Opening http://127.0.0.1:5175 in your default browser...
    start "" "http://127.0.0.1:5175"
    echo.
    pause
    exit /b 0
)

echo [DEV] Launching development servers ^(Vite + Express watch^)...
echo       Client : http://127.0.0.1:5175
echo       API    : http://127.0.0.1:4176
echo       Press Ctrl+C in this window to stop both servers.
echo.
start "" /b cmd /c "(timeout /t 3 /nobreak >nul 2>&1 || ping -n 4 127.0.0.1 >nul) & start http://127.0.0.1:5175"
call npm run dev
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] Dev server exited with code %EXIT_CODE%.
    goto :fail
)
exit /b 0

:check_port
node -e "var net=require('net');var s=net.createConnection({host:'127.0.0.1',port:%~1});s.on('connect',function(){s.destroy();process.exit(0)});s.on('error',function(){process.exit(1)});setTimeout(function(){process.exit(1)},500)" >nul 2>&1
exit /b %ERRORLEVEL%

:usage
echo Usage: start-creature-studio.bat [dev ^| --dev ^| --check ^| --help]
echo.
echo   ^(no arguments^)  Build if needed and launch production mode on http://127.0.0.1:4176
echo   dev, --dev      Launch Vite + Express watch dev mode on http://127.0.0.1:5175
echo   --check         Verify Node.js, npm, build artifacts, and port status without launching
echo   --help          Show this help message
exit /b 0

:fail
echo.
pause
exit /b 1
