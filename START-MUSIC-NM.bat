@echo off
title MUSIC NM
cd /d "%~dp0"
echo ======================================
echo          MUSIC NM - LOCAL APP
echo ======================================
echo.
echo Starting local server...
start "" http://127.0.0.1:8000/songnmfy/
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0START-MUSIC-NM.ps1"
pause
