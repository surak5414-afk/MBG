@echo off
title Sync Mallu Battlegrounds to GitHub
cd /d "%~dp0"

echo ========================================================
echo   SYNCING d:\MBG TO GITHUB (auto-updates Render/Replit!)
echo ========================================================
echo.

if not exist ".git" goto no_git

git remote get-url origin >nul 2>&1
if not errorlevel 1 goto have_remote

echo No GitHub remote linked yet!
set "REPO_URL="
set /p REPO_URL="Paste your GitHub repo URL (e.g. https://github.com/you/MBG.git): "
if "%REPO_URL%"=="" goto cancelled
git remote add origin "%REPO_URL%"

:have_remote
git add -A
git status -s
echo.

git diff --cached --quiet
if not errorlevel 1 goto nothing_new

set "MSG=Update MBG characters/game (%date% %time%)"
git commit -m "%MSG%"
git branch -M main
git push -u origin main
if errorlevel 1 goto push_failed

echo.
echo [OK] Synced to GitHub! Render will auto-redeploy in ~30 seconds.
pause
exit /b 0

:nothing_new
git branch -M main
git push -u origin main
if errorlevel 1 goto push_failed
echo.
echo [OK] Everything is already committed and synced to GitHub!
pause
exit /b 0

:push_failed
echo.
echo [!] Push failed. Check your GitHub login or internet connection.
pause
exit /b 1

:no_git
echo [ERROR] Git repo not initialized yet.
pause
exit /b 1

:cancelled
echo Cancelled.
pause
exit /b 1
