@echo off
setlocal
cd /d "%~dp0"
if "%~1"=="" (
  echo Usage: install-connection.bat ^<32-character Chrome extension ID^> 1>&2
  exit /b 1
)
if not exist ".venv-headless\Scripts\python.exe" (
  where py >nul 2>nul
  if not errorlevel 1 (
    py -3 -m venv .venv-headless
  ) else (
    python -m venv .venv-headless
  )
  if errorlevel 1 exit /b 1
)
".venv-headless\Scripts\python.exe" -m pip install -r requirements-headless.txt -r requirements-windows.txt
if errorlevel 1 exit /b 1
".venv-headless\Scripts\python.exe" -m playwright install chromium
if errorlevel 1 exit /b 1
".venv-headless\Scripts\python.exe" install_native.py "%~1"
exit /b %errorlevel%
