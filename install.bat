@echo off
setlocal
echo Launching Seedance Music Remover installer...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo Installation failed with error code %ERRORLEVEL%.
    echo If permission was denied writing to ProgramData, right-click install.bat and choose "Run as administrator".
)
echo.
pause
