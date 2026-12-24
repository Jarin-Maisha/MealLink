@echo off
setlocal
title MealLink LAN Server (0.0.0.0:8000)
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

REM Auto-detect current local IPv4 address (prefers active outbound route, falls back to first non-loopback IPv4)
set "LAN_IP="
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "$ip = $null; try { $s = New-Object Net.Sockets.Socket([Net.Sockets.AddressFamily]::InterNetwork, [Net.Sockets.SocketType]::Dgram, [Net.Sockets.ProtocolType]::Udp); $s.Connect('8.8.8.8', 53); $ip = ([Net.IPEndPoint]$s.LocalEndPoint).Address.IPAddressToString; $s.Close() } catch {}; if (-not $ip -or $ip -eq '127.0.0.1' -or $ip -like '169.254.*') { $ip = [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object { $_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -notin @('Loopback','Tunnel') } | ForEach-Object { $_.GetIPProperties().UnicastAddresses } | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' -and $_.Address.IPAddressToString -notlike '169.254.*' -and $_.Address.IPAddressToString -ne '127.0.0.1' } | Select-Object -First 1 -ExpandProperty Address | ForEach-Object { $_.IPAddressToString } }; if ($ip) { Write-Output $ip }"`) do set "LAN_IP=%%I"

echo.
echo MealLink URLs (this PC):
echo   Landing Page:   http://127.0.0.1:8000/
echo   Login/Register: http://127.0.0.1:8000/auth.html
echo   API Docs:       http://127.0.0.1:8000/docs
echo   Health Check:   http://127.0.0.1:8000/api/health
echo.
if defined LAN_IP (
    echo Detected Local IPv4: %LAN_IP%
    echo.
    echo MealLink LAN URLs (devices on the same Wi-Fi):
    echo   Landing Page:   http://%LAN_IP%:8000/
    echo   Login/Register: http://%LAN_IP%:8000/auth.html
    echo   API Docs:       http://%LAN_IP%:8000/docs
    echo   Health Check:   http://%LAN_IP%:8000/api/health
) else (
    echo [WARNING] Could not auto-detect a local IPv4 address.
    echo Run "ipconfig" to find your Wi-Fi IPv4 Address, then open http://YOUR-LOCAL-IP:8000/
)
echo.

"venv\Scripts\python.exe" -m uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
pause
endlocal
