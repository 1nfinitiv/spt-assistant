@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -File ".\launch.ps1" -Check
if errorlevel 1 pause
