@echo off
title Mallu Battlegrounds (MBG) - ONLINE TUNNEL
echo ========================================================
echo   Starting Mallu Battlegrounds Server + Public HTTPS URL
echo ========================================================
echo.
start "MBG Server" cmd /c "cd /d %~dp0 && python server.py 8080"
timeout /t 2 /nobreak >nul
echo Starting Cloudflare Tunnel... Copy the https://*.trycloudflare.com link below!
echo.
set "CF=cloudflared"
where cloudflared >nul 2>&1 || set "CF=C:\Program Files (x86)\cloudflared\cloudflared.exe"
"%CF%" tunnel --url http://127.0.0.1:8080
pause
