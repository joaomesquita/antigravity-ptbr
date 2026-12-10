@echo off
chcp 65001 >nul
title Tradutor PT-BR - Google Antigravity
cd /d "%~dp0.."
echo Iniciando Google Antigravity em Portugues (BR)...
echo (Certifique-se de que o Antigravity nao esteja aberto na bandeja do sistema)
echo.
node src/cli.mjs start %*
if errorlevel 1 (
  echo.
  echo Ocorreu um erro ao iniciar. Pressione qualquer tecla para fechar...
  pause >nul
)
