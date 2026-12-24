@echo off
cd /d "%~dp0"
start "Odevayka server" cmd /k python -m http.server 8080
timeout /t 1 /nobreak >nul
start "" "http://localhost:8080"
