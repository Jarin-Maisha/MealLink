@echo off
setlocal
title MealLink Local Server (127.0.0.1:8000)
cd /d "%~dp0"

if not exist "venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment not found at venv\Scripts\python.exe
    pause
    exit /b 1
)

REM Start XAMPP MySQL if port 3306 is not already listening (never modifies existing data)
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 3306); $c.Close(); exit 0 } catch { exit 1 }"
if errorlevel 1 (
    if exist "C:\xampp\mysql\bin\mysqld.exe" (
        echo Starting XAMPP MySQL...
        start "XAMPP MySQL" /MIN "C:\xampp\mysql\bin\mysqld.exe" --defaults-file="C:\xampp\mysql\bin\my.ini" --standalone
        timeout /t 3 /nobreak >nul
    ) else (
        echo [WARNING] MySQL is not running on 127.0.0.1:3306. Start MySQL in XAMPP Control Panel first.
    )
)

echo.
echo MealLink URLs (this PC only):
echo   Landing Page:   http://127.0.0.1:8000/
echo   Login/Register: http://127.0.0.1:8000/auth.html
echo   API Docs:       http://127.0.0.1:8000/docs
echo   Health Check:   http://127.0.0.1:8000/api/health
echo.

"venv\Scripts\python.exe" -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
pause
endlocal
