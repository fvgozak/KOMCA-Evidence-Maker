@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv-headless\Scripts\python.exe" (
  where py >nul 2>nul
  if not errorlevel 1 (
    py -3 -m venv .venv-headless
  ) else (
    python -m venv .venv-headless
  )
  if errorlevel 1 exit /b 1
)
".venv-headless\Scripts\python.exe" -m pip install -r requirements-headless.txt
if errorlevel 1 exit /b 1
".venv-headless\Scripts\python.exe" -m playwright install chromium
if errorlevel 1 exit /b 1
".venv-headless\Scripts\python.exe" headless_engine.py
exit /b %errorlevel%
