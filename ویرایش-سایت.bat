@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title Mashq Editor

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Please install it from https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\astro\package.json" (
  echo Installing dependencies for the first time...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

node tools\editor.mjs
if errorlevel 1 pause
