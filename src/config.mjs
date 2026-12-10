import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const DEFAULT_PORT = 9222;
export const DEFAULT_LOCALE = 'pt-BR';
export const CONFIG_FILE = path.join(PROJECT_ROOT, 'antigravity-ptbr.config.json');

/**
 * Carrega configuração opcional salva em antigravity-ptbr.config.json.
 */
export function loadUserConfig() {
  if (!fs.existsSync(CONFIG_FILE)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`Erro ao ler ${CONFIG_FILE}: ${err.message}`);
  }
}

/**
 * Retorna a lista de caminhos candidatos para o executável do Antigravity no sistema atual.
 */
export function getCandidateExecutablePaths() {
  const candidates = [];

  if (process.env.ANTIGRAVITY_EXE) {
    candidates.push(process.env.ANTIGRAVITY_EXE);
  }

  const userConfig = loadUserConfig();
  if (userConfig.executablePath) {
    candidates.push(userConfig.executablePath);
  }

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

    candidates.push(
      path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Programs', 'antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Google', 'Antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Programs', 'Google', 'Antigravity', 'Antigravity.exe'),
      path.join(programFiles, 'Antigravity', 'Antigravity.exe'),
      path.join(programFiles, 'Google', 'Antigravity', 'Antigravity.exe'),
      path.join(programFilesX86, 'Antigravity', 'Antigravity.exe'),
      path.join(programFilesX86, 'Google', 'Antigravity', 'Antigravity.exe')
    );

    // Instalações Squirrel / Electron podem ter subpasta app-X.Y.Z
    const squirrelRoots = [
      path.join(localAppData, 'Antigravity'),
      path.join(localAppData, 'Google', 'Antigravity')
    ];
    for (const root of squirrelRoots) {
      if (fs.existsSync(root)) {
        try {
          const entries = fs.readdirSync(root, { withFileTypes: true });
          const appDirs = entries
            .filter((e) => e.isDirectory() && /^app-\d+/i.test(e.name))
            .map((e) => e.name)
            .sort()
            .reverse();
          for (const dir of appDirs) {
            candidates.push(path.join(root, dir, 'Antigravity.exe'));
          }
        } catch {
          // Ignora erros de leitura de pasta
        }
      }
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Antigravity.app/Contents/MacOS/Antigravity',
      path.join(os.homedir(), 'Applications', 'Antigravity.app', 'Contents', 'MacOS', 'Antigravity')
    );
  } else {
    candidates.push(
      '/usr/bin/antigravity',
      '/usr/local/bin/antigravity',
      '/opt/Antigravity/antigravity',
      path.join(os.homedir(), '.local', 'bin', 'antigravity')
    );
  }

  // Remove duplicados mantendo ordem
  return [...new Set(candidates.filter(Boolean))];
}

/**
 * Encontra o primeiro executável válido do Antigravity.
 */
export function findAntigravityExecutable(explicitPath) {
  if (explicitPath) {
    const resolved = path.resolve(explicitPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Executável não encontrado no caminho informado: ${resolved}`);
    }
    return resolved;
  }

  const candidates = getCandidateExecutablePaths();
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

/**
 * Faz o parse simples dos argumentos da CLI.
 */
export function parseArgs(argv) {
  const args = argv.slice(2);
  let command = 'start';
  const options = {
    port: DEFAULT_PORT,
    locale: DEFAULT_LOCALE,
    exe: null,
    output: path.join(PROJECT_ROOT, 'missing-strings.json'),
    pollMs: 2000,
    verbose: false,
    help: false
  };

  const validCommands = new Set([
    'start',
    'attach',
    'watch',
    'scan',
    'doctor',
    'revert',
    'install',
    'uninstall',
    'help'
  ]);
  let index = 0;

  if (args[0] && !args[0].startsWith('-')) {
    if (validCommands.has(args[0])) {
      command = args[0];
      index = 1;
    } else {
      throw new Error(`Comando desconhecido: "${args[0]}". Use --help para ver os comandos.`);
    }
  }

  for (let i = index; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') {
      options.help = true;
    } else if (arg === '-v' || arg === '--verbose') {
      options.verbose = true;
    } else if (arg === '-p' || arg === '--port') {
      const next = args[++i];
      const port = Number(next);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`Porta inválida: ${next}`);
      }
      options.port = port;
    } else if (arg === '-e' || arg === '--exe') {
      options.exe = args[++i];
      if (!options.exe) {
        throw new Error('Faltou informar o caminho após --exe');
      }
    } else if (arg === '-l' || arg === '--locale') {
      options.locale = args[++i] || DEFAULT_LOCALE;
    } else if (arg === '-o' || arg === '--output') {
      options.output = path.resolve(args[++i] || 'missing-strings.json');
    } else if (arg === '--poll') {
      const ms = Number(args[++i]);
      if (!Number.isFinite(ms) || ms < 500) {
        throw new Error('O intervalo --poll deve ser um número >= 500 (ms).');
      }
      options.pollMs = ms;
    } else {
      throw new Error(`Opção desconhecida: ${arg}`);
    }
  }

  if (options.help) {
    command = 'help';
  }

  return { command, options };
}
