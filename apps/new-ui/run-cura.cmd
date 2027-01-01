@echo off
rem Starts the new Cura UI as a desktop window (live reload). Double-click or run: run-cura.cmd
set "PATH=B:\js;%PATH%"
cd /d "%~dp0"
npx concurrently -k "vite --port 5174 --strictPort" "wait-on http://localhost:5174 && cross-env CURA_DEV_URL=http://localhost:5174 electron ."
