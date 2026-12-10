#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  CONFIG_FILE,
  DEFAULT_LOCALE,
  DEFAULT_PORT,
  PROJECT_ROOT,
  findAntigravityExecutable,
  getCandidateExecutablePaths,
  parseArgs
} from './config.mjs';
import { loadDictionary } from './dictionary.mjs';
import { buildInjectionScript } from './injected/translator.mjs';
import {
  CdpSession,
  assertRuntimeSupport,
  filterUiTargets,
  getCdpVersion,
  listCdpTargets,
  waitForCdp
} from './cdp.mjs';

function printHelp() {
  console.log(`
Tradutor PT-BR para Google Antigravity (via CDP)

Uso:
  node src/cli.mjs <comando> [opções]

Comandos:
  start      Inicia o Antigravity com CDP e aplica a tradução PT-BR em tempo real (padrão)
  attach     Conecta a um Antigravity já aberto com --remote-debugging-port
  watch      Sentinela contínuo: aguarda o Antigravity abrir e traduz automaticamente sempre
  install    Cria o atalho PT-BR na Área de Trabalho e ativa o sentinela automático (Windows)
  uninstall  Desativa o sentinela automático e remove da inicialização do Windows
  scan       Ativa o modo coletor para exportar textos em inglês ainda sem tradução
  doctor     Executa diagnóstico completo (Node, executável, dicionários e porta CDP)
  revert     Restaura instantaneamente o idioma original (Inglês) nas janelas conectadas
  help       Mostra esta ajuda

Opções:
  -p, --port <n>       Porta CDP local (padrão: ${DEFAULT_PORT})
  -e, --exe <caminho>  Caminho manual para o Antigravity.exe
  -l, --locale <id>    Idioma do dicionário (padrão: ${DEFAULT_LOCALE})
  -o, --output <arq>   Arquivo de saída do modo scan (padrão: missing-strings.json)
  --poll <ms>          Intervalo de detecção de novas janelas em ms (padrão: 2000)
  -v, --verbose        Exibe logs detalhados

Atalho dentro do Antigravity:
  Ctrl + Alt + Shift + L   Alterna entre Português (BR) e Inglês sem reiniciar o app
`);
}

function logInfo(msg) {
  console.log(`[PT-BR] ${msg}`);
}

function logWarn(msg) {
  console.warn(`[AVISO] ${msg}`);
}

function logError(msg) {
  console.error(`[ERRO] ${msg}`);
}

function launchAntigravity(exePath, port) {
  logInfo(`Iniciando Antigravity: ${exePath}`);
  const child = spawn(exePath, [`--remote-debugging-port=${port}`], {
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
  return child;
}

async function runDoctor(options) {
  console.log('\n=== Diagnóstico: Tradutor PT-BR para Antigravity ===\n');
  let hasIssues = false;

  // 1. Node.js e WebSocket/fetch
  try {
    assertRuntimeSupport();
    console.log(`[OK] Node.js ${process.version} (fetch e WebSocket nativos disponíveis)`);
  } catch (err) {
    console.log(`[FALHA] ${err.message}`);
    hasIssues = true;
  }

  // 2. Dicionários
  try {
    const dict = loadDictionary(options.locale);
    console.log(
      `[OK] Dicionário "${dict.locale}" válido: ${dict.stats.exactCount} termos exatos + ${dict.stats.patternCount} padrões dinâmicos (${dict.stats.filesLoaded.join(', ')})`
    );
  } catch (err) {
    console.log(`[FALHA] Erro nos dicionários: ${err.message}`);
    hasIssues = true;
  }

  // 3. Executável do Antigravity
  try {
    const exe = findAntigravityExecutable(options.exe);
    if (exe) {
      console.log(`[OK] Executável encontrado: ${exe}`);
    } else {
      hasIssues = true;
      console.log('[AVISO] Executável do Antigravity não encontrado automaticamente.');
      console.log('        Caminhos verificados:');
      for (const candidate of getCandidateExecutablePaths()) {
        console.log(`        - ${candidate}`);
      }
      console.log(
        `        Dica: passe --exe "C:\\caminho\\Antigravity.exe" ou salve {"executablePath": "..."} em ${CONFIG_FILE}`
      );
    }
  } catch (err) {
    console.log(`[FALHA] ${err.message}`);
    hasIssues = true;
  }

  // 4. Porta CDP ativa
  const cdpVersion = await getCdpVersion(options.port);
  if (cdpVersion) {
    console.log(
      `[OK] Porta CDP ${options.port} ativa! Browser: ${cdpVersion.Browser || 'desconhecido'}`
    );
    try {
      const targets = await listCdpTargets(options.port);
      const uiTargets = filterUiTargets(targets);
      console.log(
        `[OK] ${uiTargets.length} janela(s)/painel(is) de UI detectado(s) (total de targets: ${targets.length})`
      );
      for (const t of uiTargets) {
        console.log(`     • [${t.type}] ${t.title || '(sem título)'} — ${t.url}`);
      }
    } catch (err) {
      console.log(`[AVISO] Não foi possível listar targets CDP: ${err.message}`);
    }
  } else {
    console.log(`[INFO] Nenhuma instância CDP respondendo em http://127.0.0.1:${options.port} no momento.`);
    console.log('       Para testar o suporte a CDP no Antigravity 2.39.0:');
    console.log('       1. Feche o Antigravity completamente (inclusive o ícone na bandeja do Windows).');
    console.log('       2. Execute: npm start');
  }

  console.log('\n' + (hasIssues ? 'Diagnóstico concluído com alertas.' : 'Tudo pronto para uso!') + '\n');
}

async function runRevert(options) {
  assertRuntimeSupport();
  const cdpVersion = await getCdpVersion(options.port);
  if (!cdpVersion) {
    logError(`Nenhuma instância do Antigravity com CDP ativa na porta ${options.port}.`);
    process.exitCode = 1;
    return;
  }

  const targets = filterUiTargets(await listCdpTargets(options.port));
  if (targets.length === 0) {
    logWarn('Nenhuma janela de UI encontrada para restaurar.');
    return;
  }

  let restored = 0;
  for (const target of targets) {
    const session = new CdpSession(target.webSocketDebuggerUrl, target);
    try {
      await session.connect();
      const ok = await session.evaluate(
        'Boolean(window.__AGY_PTBR__ && (window.__AGY_PTBR__.restore(), true))'
      );
      if (ok) restored += 1;
    } catch (err) {
      if (options.verbose) {
        logWarn(`Falha ao restaurar "${target.title}": ${err.message}`);
      }
    } finally {
      session.close();
    }
  }

  logInfo(`Idioma original (Inglês) restaurado em ${restored}/${targets.length} janela(s).`);
}

function saveMissingStrings(outputPath, mergedMissing) {
  const sorted = {};
  const keys = Object.keys(mergedMissing).sort((a, b) => {
    const diff = (mergedMissing[b].count || 0) - (mergedMissing[a].count || 0);
    return diff !== 0 ? diff : a.localeCompare(b);
  });
  for (const k of keys) {
    sorted[k] = mergedMissing[k];
  }
  fs.writeFileSync(outputPath, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
  return keys.length;
}

async function runLiveSession(options, { autoLaunch, scanMode }) {
  assertRuntimeSupport();

  const dict = loadDictionary(options.locale);
  logInfo(
    `Dicionário "${dict.locale}" carregado: ${dict.stats.exactCount} termos + ${dict.stats.patternCount} padrões dinâmicos.`
  );

  let cdpVersion = await getCdpVersion(options.port);

  if (cdpVersion && autoLaunch) {
    // Se já está aberto (ex.: minimizado na bandeja com CDP ativo), reenvia sinal para trazer a janela à frente
    const exePath = findAntigravityExecutable(options.exe);
    if (exePath) {
      launchAntigravity(exePath, options.port);
      await new Promise((r) => setTimeout(r, 800));
    }
  } else if (!cdpVersion && autoLaunch) {
    const exePath = findAntigravityExecutable(options.exe);
    if (!exePath) {
      logError('Não foi possível encontrar o Antigravity.exe automaticamente.');
      logError(
        `Execute "npm run doctor" para ver os caminhos verificados ou informe --exe "C:\\caminho\\Antigravity.exe".`
      );
      process.exitCode = 1;
      return;
    }

    launchAntigravity(exePath, options.port);
    logInfo(`Aguardando Antigravity abrir com CDP na porta ${options.port}...`);
    cdpVersion = await waitForCdp(options.port, 18000, 450);

    if (!cdpVersion) {
      logError(`O Antigravity não abriu a porta CDP ${options.port} dentro do tempo limite.`);
      console.log('\nCausas mais comuns:');
      console.log('  1. O Antigravity já estava aberto (ou rodando em segundo plano na bandeja do Windows).');
      console.log('     → Feche-o completamente pela bandeja do sistema / Gerenciador de Tarefas e tente novamente.');
      console.log('  2. Esta build do Antigravity pode ter bloqueado a flag --remote-debugging-port.');
      console.log('     → Teste abrir manualmente no PowerShell com:');
      console.log(`       & "${exePath}" --remote-debugging-port=${options.port}`);
      console.log(`       e depois rode: npm run doctor\n`);
      process.exitCode = 1;
      return;
    }
  } else if (!cdpVersion) {
    logError(`Nenhuma instância CDP ativa na porta ${options.port}.`);
    logError('Use "npm start" para abrir o Antigravity já com CDP, ou inicie-o com --remote-debugging-port=9222.');
    process.exitCode = 1;
    return;
  }

  logInfo(`Conectado ao Antigravity (${cdpVersion.Browser || 'Electron'}) na porta ${options.port}.`);
  if (scanMode) {
    logInfo(`Modo coletor ATIVO! Navegue pelas telas do Antigravity (Configurações, Projetos, Skills, etc.).`);
    logInfo(`Os textos ainda não traduzidos serão salvos continuamente em: ${options.output}`);
  } else {
    logInfo('Tradução PT-BR ativa! Use Ctrl+Alt+Shift+L dentro do Antigravity para alternar PT-BR / EN.');
  }
  logInfo('Pressione Ctrl+C neste terminal para encerrar o monitor (a tradução já aplicada continua funcionando).\n');

  const injectionScript = buildInjectionScript({
    locale: dict.locale,
    exact: dict.exact,
    patterns: dict.patterns,
    scanMode,
    enableShortcut: true
  });

  const sessions = new Map(); // targetId -> CdpSession
  const mergedMissing = {};
  let lastSavedCount = -1;
  let stopping = false;
  let emptyPolls = 0;

  async function attachToTarget(target) {
    if (sessions.has(target.id)) return;
    const session = new CdpSession(target.webSocketDebuggerUrl, target);
    sessions.set(target.id, session);

    session.onCloseCallback = () => {
      sessions.delete(target.id);
      if (options.verbose && !stopping) {
        logInfo(`Janela fechada/desconectada: ${target.title || target.id}`);
      }
    };

    try {
      await session.connect();
      await session.send('Page.enable').catch(() => {});
      await session.send('Runtime.enable').catch(() => {});
      await session.send('Page.addScriptToEvaluateOnNewDocument', {
        source: injectionScript
      }).catch(() => {});

      const result = await session.evaluate(injectionScript);
      const stats = result?.stats;
      logInfo(
        `Tradutor injetado em "${target.title || target.url}" (${stats ? `${stats.textTranslatedCount} textos + ${stats.attrTranslatedCount} atributos traduzidos` : 'ativo'})`
      );
    } catch (err) {
      sessions.delete(target.id);
      session.close();
      if (options.verbose) {
        logWarn(`Falha ao injetar em "${target.title || target.id}": ${err.message}`);
      }
    }
  }

  async function collectMissingFromSessions() {
    if (!scanMode || sessions.size === 0) return;
    for (const [, session] of sessions.entries()) {
      try {
        const missing = await session.evaluate(
          'window.__AGY_PTBR__ ? window.__AGY_PTBR__.getMissing() : {}'
        );
        if (missing && typeof missing === 'object') {
          for (const [text, info] of Object.entries(missing)) {
            if (!mergedMissing[text]) {
              mergedMissing[text] = info;
            } else {
              mergedMissing[text].count = Math.max(mergedMissing[text].count || 1, info.count || 1);
            }
          }
        }
      } catch {
        // Ignora sessões momentaneamente ocupadas
      }
    }

    const total = Object.keys(mergedMissing).length;
    if (total > 0 && total !== lastSavedCount) {
      saveMissingStrings(options.output, mergedMissing);
      lastSavedCount = total;
      logInfo(`Coletor: ${total} texto(s) candidato(s) salvo(s) em ${options.output}`);
    }
  }

  async function pollOnce() {
    if (stopping) return;
    try {
      const targets = await listCdpTargets(options.port, 1500);
      emptyPolls = 0;
      const uiTargets = filterUiTargets(targets);
      for (const target of uiTargets) {
        await attachToTarget(target);
      }
      if (scanMode) {
        await collectMissingFromSessions();
      }
    } catch {
      emptyPolls += 1;
      if (emptyPolls >= 5) {
        logInfo('Antigravity foi encerrado. Finalizando monitor.');
        shutdown();
      }
    }
  }

  let intervalId = null;

  function shutdown() {
    if (stopping) return;
    stopping = true;
    if (intervalId) clearInterval(intervalId);
    if (scanMode && Object.keys(mergedMissing).length > 0) {
      const count = saveMissingStrings(options.output, mergedMissing);
      logInfo(`Arquivo final salvo com ${count} texto(s) em: ${options.output}`);
    }
    for (const session of sessions.values()) {
      session.close();
    }
    sessions.clear();
  }

  process.on('SIGINT', () => {
    console.log('');
    logInfo('Encerrando monitor...');
    shutdown();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    shutdown();
    process.exit(0);
  });

  await pollOnce();
  intervalId = setInterval(pollOnce, options.pollMs);
}

const WATCHER_PID_FILE = path.join(PROJECT_ROOT, '.watcher.pid');
const WATCHER_LOG_FILE = path.join(PROJECT_ROOT, 'launcher.log');

function appendWatcherLog(message) {
  try {
    fs.appendFileSync(WATCHER_LOG_FILE, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch {
    // Ignora erros de escrita de log
  }
}

function replacePreviousWatcher() {
  if (fs.existsSync(WATCHER_PID_FILE)) {
    try {
      const oldPid = Number(fs.readFileSync(WATCHER_PID_FILE, 'utf8').trim());
      if (Number.isInteger(oldPid) && oldPid > 0 && oldPid !== process.pid) {
        try {
          process.kill(oldPid);
        } catch {
          // Processo antigo já encerrado
        }
      }
    } catch {
      // Ignora erro de leitura
    }
  }
  try {
    fs.writeFileSync(WATCHER_PID_FILE, String(process.pid), 'utf8');
  } catch {
    // Ignora
  }
}

async function runWatcherDaemon(options) {
  assertRuntimeSupport();
  replacePreviousWatcher();

  try {
    fs.writeFileSync(WATCHER_LOG_FILE, '', 'utf8');
  } catch {
    // Ignora
  }

  let dict = loadDictionary(options.locale);
  let injectionScript = buildInjectionScript({
    locale: dict.locale,
    exact: dict.exact,
    patterns: dict.patterns,
    scanMode: false,
    enableShortcut: true
  });

  const startupMsg = `Sentinela PT-BR iniciado (PID ${process.pid}, porta ${options.port}, ${dict.stats.exactCount} termos + ${dict.stats.patternCount} padrões).`;
  logInfo(startupMsg);
  appendWatcherLog(startupMsg);

  const sessions = new Map();
  let wasConnected = false;
  let connectedAt = 0;
  let stopping = false;
  let timerId = null;

  function getNextDelayMs() {
    if (!wasConnected) {
      // Aguardando o Antigravity abrir: checagem rápida local (~700ms) para resposta ágil
      return Math.min(options.pollMs, 700);
    }
    if (Date.now() - connectedAt < 6000) {
      // Burst inicial: captura rapidamente janelas e painéis que montam logo na abertura
      return 250;
    }
    // Em regime estável: intervalo relaxado para consumo praticamente zero de CPU
    return Math.max(options.pollMs, 2500);
  }

  function scheduleNextPoll() {
    if (stopping) return;
    timerId = setTimeout(async () => {
      await pollOnce();
      scheduleNextPoll();
    }, getNextDelayMs());
  }

  async function attachToTarget(target) {
    if (sessions.has(target.id)) return;
    const session = new CdpSession(target.webSocketDebuggerUrl, target);
    sessions.set(target.id, session);

    session.onCloseCallback = () => {
      sessions.delete(target.id);
    };

    try {
      await session.connect();
      await session.send('Page.enable').catch(() => {});
      await session.send('Runtime.enable').catch(() => {});
      await session
        .send('Page.addScriptToEvaluateOnNewDocument', { source: injectionScript })
        .catch(() => {});

      const result = await session.evaluate(injectionScript);
      const stats = result?.stats;
      const msg = `Tradutor injetado em "${target.title || target.url}" (${
        stats ? `${stats.textTranslatedCount} textos + ${stats.attrTranslatedCount} atributos` : 'ativo'
      })`;
      if (options.verbose) logInfo(msg);
      appendWatcherLog(msg);
    } catch (err) {
      sessions.delete(target.id);
      session.close();
      if (options.verbose) logWarn(`Falha ao injetar: ${err.message}`);
    }
  }

  async function pollOnce() {
    if (stopping) return;
    try {
      const targets = await listCdpTargets(options.port, 1000);
      if (!wasConnected) {
        wasConnected = true;
        connectedAt = Date.now();
        // Recarrega dicionários do disco sempre que o Antigravity abre novamente
        try {
          dict = loadDictionary(options.locale);
          injectionScript = buildInjectionScript({
            locale: dict.locale,
            exact: dict.exact,
            patterns: dict.patterns,
            scanMode: false,
            enableShortcut: true
          });
        } catch (err) {
          appendWatcherLog(`Erro ao recarregar dicionário: ${err.message}`);
        }
        appendWatcherLog(`Antigravity detectado na porta ${options.port}.`);
      }

      const uiTargets = filterUiTargets(targets);
      for (const target of uiTargets) {
        await attachToTarget(target);
      }
    } catch {
      if (wasConnected) {
        wasConnected = false;
        connectedAt = 0;
        for (const session of sessions.values()) {
          session.close();
        }
        sessions.clear();
        appendWatcherLog('Antigravity encerrado. Aguardando próxima abertura...');
      }
    }
  }

  function shutdown() {
    if (stopping) return;
    stopping = true;
    if (timerId) clearTimeout(timerId);
    for (const session of sessions.values()) {
      session.close();
    }
    sessions.clear();
    try {
      if (
        fs.existsSync(WATCHER_PID_FILE) &&
        fs.readFileSync(WATCHER_PID_FILE, 'utf8').trim() === String(process.pid)
      ) {
        fs.unlinkSync(WATCHER_PID_FILE);
      }
    } catch {
      // Ignora
    }
    appendWatcherLog('Sentinela PT-BR encerrado.');
  }

  process.on('SIGINT', () => {
    shutdown();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    shutdown();
    process.exit(0);
  });

  await pollOnce();
  scheduleNextPoll();
}

function runWindowsScript(scriptRelPath, extraArgs = []) {
  if (process.platform !== 'win32') {
    logError('A instalação automática de atalho/sentinela atualmente está disponível apenas no Windows.');
    logInfo('No macOS/Linux, execute: node src/cli.mjs start');
    process.exitCode = 1;
    return Promise.resolve();
  }
  const scriptPath = path.join(PROJECT_ROOT, scriptRelPath);
  return new Promise((resolve, reject) => {
    const child = spawn(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...extraArgs],
      { stdio: 'inherit', cwd: PROJECT_ROOT }
    );
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code && code !== 0) {
        process.exitCode = code;
      }
      resolve();
    });
  });
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv);
  } catch (err) {
    logError(err.message);
    printHelp();
    process.exit(1);
  }

  const { command, options } = parsed;

  if (command === 'help') {
    printHelp();
    return;
  }

  if (command === 'doctor') {
    await runDoctor(options);
    return;
  }

  if (command === 'revert') {
    await runRevert(options);
    return;
  }

  if (command === 'attach') {
    await runLiveSession(options, { autoLaunch: false, scanMode: false });
    return;
  }

  if (command === 'watch') {
    await runWatcherDaemon(options);
    return;
  }

  if (command === 'install') {
    await runWindowsScript('scripts/criar-atalho.ps1', ['-Port', String(options.port)]);
    return;
  }

  if (command === 'uninstall') {
    await runWindowsScript('scripts/remover-automatico.ps1');
    return;
  }

  if (command === 'scan') {
    await runLiveSession(options, { autoLaunch: true, scanMode: true });
    return;
  }

  // start (padrão)
  await runLiveSession(options, { autoLaunch: true, scanMode: false });
}

main().catch((err) => {
  logError(err.message);
  process.exit(1);
});
