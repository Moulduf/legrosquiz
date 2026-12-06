@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo       LE GRAND QUIZ DE NOEL
echo ============================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe. Installe la version LTS puis relance ce fichier.
  echo https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installation des composants du quiz...
  call npm install
  if errorlevel 1 pause & exit /b 1
)
echo.
echo Le quiz demarre. Garde cette fenetre ouverte.
echo Sur cet ordinateur : http://localhost:3000/host
node server.js
pause
