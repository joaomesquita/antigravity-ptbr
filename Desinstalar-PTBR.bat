@echo off
chcp 65001 >nul
title Desinstalador - Traducao PT-BR para Google Antigravity
cd /d "%~dp0"

echo ============================================================
echo   Traducao PT-BR para Google Antigravity (Desinstalador)
echo ============================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\remover-automatico.ps1" -RemoveDesktopShortcut

echo.
echo ============================================================
echo   Desinstalacao concluida! O Antigravity voltou ao padrao.
echo ============================================================
echo.
pause
