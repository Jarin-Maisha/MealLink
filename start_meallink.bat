@echo off
setlocal
title MealLink Hybrid Server (Localhost + LAN + Public HTTPS)
cd /d "%~dp0"

if not exist "venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found at venv\Scripts\python.exe
    echo Create it and run: pip install -r requirements.txt
    pause
    exit /b 1
)

echo Launching MealLink...
"venv\Scripts\python.exe" "scripts\run_hybrid.py" %*

if errorlevel 1 (
    echo.
    echo MealLink encountered an error. Review the message above.
    pause
    exit /b 1
)

endlocal
