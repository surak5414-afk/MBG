@echo off
title Sync Mallu Battlegrounds to GitHub
cd /d "%~dp0"

echo ========================================================
echo   SYNCING d:\MBG TO GITHUB (auto-updates Render/Replit!)
echo ========================================================
echo.

if not exist ".git" (
    echo [ERROR] Git repo not initialized yet. Run setup first!
    pause
    exit /b 1
)

git remote get-url origin >nul 2>&1
if errorlevel 1 (
    echo No GitHub remote linked yet!
    set /p REPO_URL="Paste your GitHub repo URL (e.g. https://github.com/you/MBG.git): "
    if "%REPO_URL%"=="" (
        echo Cancelled.
        pause
        exit /b 1
    )
    git remote add origin "%REPO_URL%"
)

git add -A
git status -s
echo.

git diff --cached --quiet
if not errorlevel 1 (
    echo Nothing new to sync! Everything matches GitHub.
    pause
    exit /b 0
)

set "MSG=Update MBG characters/game (%date% %time%)"
git commit -m "%MSG%"
git branch -M main
git push -u origin main

if errorlevel 1 (
    echo.
    echo [!] Push failed. Check your GitHub login or internet connection.
) else (
    echo.
    echo [OK] Synced to GitHub! Render will auto-redeploy in ~30 seconds.
)
pause
