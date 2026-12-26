@echo off
setlocal EnableExtensions
cd /d "%~dp0"
chcp 65001 >nul
set "PYTHONUTF8=1"
set "UV_LINK_MODE=copy"
where git >nul 2>&1 || goto :git
if not exist ".venv\Scripts\python.exe" (
  where uv >nul 2>&1 || goto :tools
  uv sync --frozen --no-dev || goto :fail
)
if not exist "web\dist\index.html" (
  where npm.cmd >nul 2>&1 || goto :tools
  pushd web
  call npm.cmd ci --no-audit --no-fund || goto :fail
  call npm.cmd run build || goto :fail
  popd
)
".venv\Scripts\python.exe" -m devloop %*
if errorlevel 1 goto :fail
exit /b 0
:git
echo Git is required. Install Git and restart this launcher.
goto :fail
:tools
echo First launch needs uv and Node.js 22. See README.md.
:fail
pause
exit /b 1
