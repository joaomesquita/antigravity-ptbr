param(
  [string]$ShortcutName = "Antigravity (PT-BR)",
  [int]$Port = 9222
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $scriptDir
$cliPath = Join-Path $projectRoot "src\cli.mjs"

if (-not (Test-Path $cliPath)) {
  throw "CLI não encontrada em: $cliPath"
}

# Remove eventual executável não-assinado antigo
$distDir = Join-Path $projectRoot "dist"
if (Test-Path $distDir) {
  Remove-Item -Path $distDir -Recurse -Force -ErrorAction SilentlyContinue
}

# Localiza Antigravity.exe (binário oficial assinado pelo Google — 100% fixável na Barra de Tarefas)
$candidateExes = @(
  (Join-Path $env:LOCALAPPDATA "Programs\Antigravity\Antigravity.exe"),
  (Join-Path $env:LOCALAPPDATA "Antigravity\Antigravity.exe"),
  (Join-Path $env:LOCALAPPDATA "Google\Antigravity\Antigravity.exe"),
  (Join-Path $env:ProgramFiles "Antigravity\Antigravity.exe"),
  (Join-Path $env:ProgramFiles "Google\Antigravity\Antigravity.exe")
)
$antigravityExe = $candidateExes | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $antigravityExe) {
  throw "Antigravity.exe não encontrado automaticamente. Verifique a instalação."
}

$nodeExe = (Get-Command node -ErrorAction Stop).Source
$conhostExe = Join-Path $env:SystemRoot "System32\conhost.exe"
$wsh = New-Object -ComObject WScript.Shell

# 1) Cria atalho do Antigravity apontando direto para o Antigravity.exe oficial com --remote-debugging-port
$desktopDir = [Environment]::GetFolderPath("Desktop")
$desktopShortcutPath = Join-Path $desktopDir "$ShortcutName.lnk"

$appShortcut = $wsh.CreateShortcut($desktopShortcutPath)
$appShortcut.TargetPath = $antigravityExe
$appShortcut.Arguments = "--remote-debugging-port=$Port"
$appShortcut.WorkingDirectory = Split-Path -Parent $antigravityExe
$appShortcut.Description = "Google Antigravity em Português (BR)"
$appShortcut.IconLocation = "$antigravityExe,0"
$appShortcut.Save()

Write-Host "[OK] Atalho do Antigravity (PT-BR) criado na Área de Trabalho:"
Write-Host "     $desktopShortcutPath"
Write-Host "     Destino: `"$antigravityExe`" --remote-debugging-port=$Port"

# 2) Cria sentinela silencioso na pasta Inicializar do Windows (usa apenas conhost.exe + node.exe assinados)
$startupDir = [Environment]::GetFolderPath("Startup")
$startupShortcutPath = Join-Path $startupDir "Antigravity-PTBR-Watcher.lnk"

$watcherShortcut = $wsh.CreateShortcut($startupShortcutPath)
$watcherShortcut.TargetPath = $conhostExe
$watcherShortcut.Arguments = "--headless `"$nodeExe`" `"$cliPath`" watch --port $Port"
$watcherShortcut.WorkingDirectory = $projectRoot
$watcherShortcut.Description = "Tradutor automático PT-BR em segundo plano para o Google Antigravity"
$watcherShortcut.IconLocation = "$antigravityExe,0"
$watcherShortcut.Save()

Write-Host "[OK] Sentinela automático registrado na Inicialização do Windows:"
Write-Host "     $startupShortcutPath"

# 3) Inicia o sentinela silencioso imediatamente (sem precisar reiniciar o PC)
Start-Process -FilePath $conhostExe -ArgumentList "--headless `"$nodeExe`" `"$cliPath`" watch --port $Port" -WorkingDirectory $projectRoot
Write-Host "[OK] Sentinela PT-BR iniciado em segundo plano agora mesmo!"

Write-Host ""
Write-Host "Como fixar na Barra de Tarefas agora:"
Write-Host "  1. Desfixe qualquer ícone antigo do Antigravity da Barra de Tarefas."
Write-Host "  2. Clique com o botão direito em '$ShortcutName' NA ÁREA DE TRABALHO -> Mostrar mais opções -> Fixar na barra de tarefas."
Write-Host "  3. Feche o Antigravity completamente (inclusive na bandeja perto do relógio, clicando com botão direito -> Quit/Sair)."
Write-Host "  4. Abra pelo ícone fixado na Barra de Tarefas: ele abrirá já traduzido em ~2 segundos!"
