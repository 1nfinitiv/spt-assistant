@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || goto missing
where npm.cmd >nul 2>nul || goto missing
where docker >nul 2>nul || goto missing
if exist ".venv\Scripts\python.exe" goto packages
where py >nul 2>nul
if errorlevel 1 (
 python -m venv .venv || goto failed
) else (
 py -3.13 -m venv .venv || goto failed
)
:packages
echo [1/3] Installing the local prediction runtime...
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt || goto failed
echo [2/3] Installing the API...
call npm.cmd ci --prefix backend --no-fund --no-audit || goto failed
echo [3/3] Installing the interface...
call npm.cmd ci --no-fund --no-audit || goto failed
echo Ready. Start Docker Desktop and open START.cmd.
if not defined SPT_UNATTENDED pause
exit /b 0
:missing
echo Please install Node.js with npm, Python 3.13 and Docker Desktop. See TESTING.md.
:failed
echo Setup failed. See the error above.
if not defined SPT_UNATTENDED pause
exit /b 1
