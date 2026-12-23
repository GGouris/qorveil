@echo off
cd /d "%~dp0"
node cli\qorveil.mjs
if errorlevel 1 pause
