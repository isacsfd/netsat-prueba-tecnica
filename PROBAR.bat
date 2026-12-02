@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Instala Node.js 24 o superior y vuelve a intentar.
  pause
  exit /b 1
)

node -e "if (Number(process.versions.node.split('.')[0]) < 24) process.exit(1)"
if errorlevel 1 (
  echo ERROR: Estas pruebas requieren Node.js 24 o superior.
  pause
  exit /b 1
)

if not exist "node_modules\swagger-ui-dist\package.json" (
  echo Instalando dependencias del proyecto...
  call npm ci
  if errorlevel 1 (
    echo ERROR: Fallo la instalacion de dependencias.
    pause
    exit /b 1
  )
)

call npm test
set "EXIT_CODE=%ERRORLEVEL%"
echo.
echo Las pruebas terminaron con codigo %EXIT_CODE%.
pause
exit /b %EXIT_CODE%
