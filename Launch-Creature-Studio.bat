@echo off
setlocal EnableExtensions
title Rain World Creature Studio

set "TARGET=%~dp0apps\creature-studio\start-creature-studio.bat"
if not exist "%TARGET%" (
    echo [ERROR] Could not find launcher: "%TARGET%"
    echo         Make sure apps\creature-studio\start-creature-studio.bat exists.
    echo.
    pause
    exit /b 1
)

call "%TARGET%" %*
set "EXIT_CODE=%ERRORLEVEL%"
endlocal & exit /b %EXIT_CODE%
