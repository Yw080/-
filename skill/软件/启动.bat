@echo off
cd /d "%~dp0"
start "" pythonw "%~dp0体检卡片生成器.py"
if errorlevel 1 start "" python "%~dp0体检卡片生成器.py"
