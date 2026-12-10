@echo off
chcp 65001 >nul
title Instalador - Traducao PT-BR para Google Antigravity
cd /d "%~dp0"

echo ============================================================
echo   Traducao PT-BR para Google Antigravity (Instalador)
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado neste computador!
  echo.
  echo Instale o Node.js 22 ou superior em: https://nodejs.org
  echo Depois de instalar, abra este arquivo novamente.
  echo.
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 22 (
  echo [ERRO] Node.js v%NODE_MAJOR% detectado, mas e necessario Node.js 22 ou superior.
  echo Atualize em: https://nodejs.org
  echo.
  pause
  exit /b 1
)

echo [OK] Node.js v%NODE_MAJOR%+ verificado.
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\criar-atalho.ps1"
if errorlevel 1 (
  echo.
  echo [ERRO] Nao foi possivel concluir a instalacao.
  echo Verifique a mensagem acima e tente novamente.
  echo.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   Instalacao concluida com sucesso!
echo ============================================================
echo.
pause
