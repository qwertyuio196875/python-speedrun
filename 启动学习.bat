@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Python Backend ^& AI Agent Interview Bank

rem Start the local dev server and open the browser.
rem This project uses port 5273 (vite.config.js) so it never clashes with other local projects.
rem Stop the server: close this window, or press Ctrl+C.

if exist "node_modules" goto start
echo [Setup] First run - installing dependencies, please wait...
call npm install
if errorlevel 1 goto installdie

:start
echo.
echo ============================================================
echo    Python Backend ^& AI Agent Interview Bank
echo    Starting local server, the browser will open by itself.
echo    If it does not, open the address printed below.
echo    Phone: scan the QR code (same Wi-Fi as this PC).
echo    Stop: close this window, or press Ctrl+C.
echo ============================================================
echo.

call npm run dev -- --open
goto done

:installdie
echo.
echo [!] Dependency install failed. Make sure Node.js 18+ is installed:
echo    https://nodejs.org
echo.
pause
exit /b 1

:done
echo.
echo Server stopped. Press any key to close this window.
pause >nul
