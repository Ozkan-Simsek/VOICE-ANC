@echo off
chcp 65001 >nul
cd /d "%~dp0"
title SESKOR 2.0 - Baslatici

where node >nul 2>nul || (echo [HATA] Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurun. & pause & exit /b 1)

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY ( where py >nul 2>nul && set "PY=py" )
if not defined PY (echo [HATA] Python 3.10+ bulunamadi. https://www.python.org adresinden kurun. & pause & exit /b 1)

if not exist node_modules (
  echo [1/3] npm bagimliliklari kuruluyor...
  call npm.cmd install || (echo [HATA] npm install basarisiz. & pause & exit /b 1)
)

%PY% -c "import fastapi, uvicorn, numpy, scipy, multipart" >nul 2>nul
if errorlevel 1 (
  echo [2/3] Python bagimliliklari kuruluyor...
  %PY% -m pip install -r backend\requirements.txt || (echo [HATA] pip install basarisiz. & pause & exit /b 1)
)

echo [3/3] Backend (FastAPI :8000) ve Frontend (Vite :5173) ayri pencerelerde baslatiliyor...
start "SESKOR Backend (FastAPI :8000)" cmd /k "cd /d %~dp0backend && %PY% -m uvicorn main:app --reload --port 8000"
start "SESKOR Frontend (Vite :5173)" cmd /k "cd /d %~dp0 && npm.cmd run dev -- --port 5173 --open"

echo.
echo Backend : http://localhost:8000/docs
echo Frontend: http://localhost:5173/
echo Kapatmak icin acilan iki konsol penceresini kapatin.
timeout /t 5 >nul
