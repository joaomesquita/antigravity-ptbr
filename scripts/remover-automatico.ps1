param(
  [string]$ShortcutName = "Antigravity (PT-BR)",
  [switch]$RemoveDesktopShortcut
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $scriptDir
$pidFile = Join-Path $projectRoot ".watcher.pid"

# Para o sentinela em execução (se houver)
if (Test-Path $pidFile) {
  $watcherPid = (Get-Content $pidFile -Raw).Trim()
  if ($watcherPid -match '^\d+$') {
    Stop-Process -Id ([int]$watcherPid) -Force -ErrorAction SilentlyContinue
    Write-Host "[OK] Sentinela PT-BR (PID $watcherPid) encerrado."
  }
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
} else {
  Write-Host "[INFO] Nenhum sentinela PT-BR em execução encontrado."
}

# Remove atalho da pasta Inicializar do Windows
$startupDir = [Environment]::GetFolderPath("Startup")
$startupShortcutPath = Join-Path $startupDir "Antigravity-PTBR-Watcher.lnk"
if (Test-Path $startupShortcutPath) {
  Remove-Item $startupShortcutPath -Force
  Write-Host "[OK] Sentinela removido da Inicialização do Windows: $startupShortcutPath"
} else {
  Write-Host "[INFO] Atalho de inicialização não encontrado."
}

# Opcionalmente remove também o atalho da Área de Trabalho
if ($RemoveDesktopShortcut) {
  $desktopDir = [Environment]::GetFolderPath("Desktop")
  $desktopShortcutPath = Join-Path $desktopDir "$ShortcutName.lnk"
  if (Test-Path $desktopShortcutPath) {
    Remove-Item $desktopShortcutPath -Force
    Write-Host "[OK] Atalho removido da Área de Trabalho: $desktopShortcutPath"
  }
}
