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
  echo ERROR: Esta prueba requiere Node.js 24 o superior.
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  if errorlevel 1 (
    echo ERROR: No se pudo crear .env desde .env.example.
    pause
    exit /b 1
  )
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

echo Iniciando API NetSat. Abre http://127.0.0.1:3000/docs en el navegador.
call npm start
set "EXIT_CODE=%ERRORLEVEL%"
echo.
echo El servidor termino con codigo %EXIT_CODE%.
pause
exit /b %EXIT_CODE%
