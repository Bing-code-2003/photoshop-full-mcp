@echo off
setlocal
pushd "%~dp0" || exit /b 1
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File ".\scripts\OneClick.ps1"
set "result=%ERRORLEVEL%"
popd
if not "%result%"=="0" echo Installation failed. See the messages above.
pause
exit /b %result%
