@echo off
:: Use English to avoid encoding issues on Windows consoles
echo Stopping Chrome processes...
taskkill /F /IM chrome.exe /T >nul 2>&1

echo Launching Chrome in Debug Mode...
set "USER_DATA_DIR=%USERPROFILE%\chrome-bot-profile"

:: Create directory if it doesn't exist
if not exist "%USER_DATA_DIR%" mkdir "%USER_DATA_DIR%"

echo User Data Directory: "%USER_DATA_DIR%"

:: Check common Chrome installation paths
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir="%USER_DATA_DIR%"
) else if exist "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir="%USER_DATA_DIR%"
) else if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" (
    start "" "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir="%USER_DATA_DIR%"
) else (
    echo.
    echo [ERROR] Chrome executable not found in standard locations.
    echo Please right-click this 'launch.bat' file, select 'Edit', and set your chrome.exe path manually.
    pause
    exit /b
)

echo.
echo [SUCCESS] Chrome launched on port 9222.
echo Please verify that a new Chrome window has opened.
pause
