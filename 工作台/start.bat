@echo off
cd /d "%~dp0"
if not exist "index.html" (
  echo index.html not found in this folder.
  pause
  exit /b 1
)
start "" "index.html"
