@echo off
rem Starts the new Crean UI as a desktop window (live reload). Double-click or run: run-crean.cmd
set "PATH=B:\js;%PATH%"
cd /d "%~dp0"
npx concurrently -k "vite --port 5174 --strictPort" "wait-on http://localhost:5174 && cross-env CREAN_DEV_URL=http://localhost:5174 electron ."
