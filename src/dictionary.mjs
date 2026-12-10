import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT, DEFAULT_LOCALE } from './config.mjs';

/**
 * Carrega e valida todos os arquivos JSON de dicionário e padrões regex de um idioma.
 */
export function loadDictionary(locale = DEFAULT_LOCALE) {
  const dirPath = path.join(PROJECT_ROOT, 'dictionaries', locale);

  if (!fs.existsSync(dirPath)) {
    throw new Error(`Pasta de dicionário não encontrada: ${dirPath}`);
  }

  const entries = fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort();

  const exact = {};
  const patterns = [];
  const filesLoaded = [];

  for (const fileName of entries) {
    const fullPath = path.join(dirPath, fileName);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    } catch (err) {
      throw new Error(`JSON inválido em ${fullPath}: ${err.message}`);
    }

    if (fileName === 'patterns.json') {
      if (!Array.isArray(parsed)) {
        throw new Error(`${fullPath} deve conter um array de regras { pattern, replacement }.`);
      }
      for (const item of parsed) {
        if (!item || typeof item.pattern !== 'string' || typeof item.replacement !== 'string') {
          throw new Error(`Regra inválida em ${fullPath}: esperado { pattern, replacement }.`);
        }
        // Valida compilação da regex
        new RegExp(item.pattern, item.flags || '');
        patterns.push({
          pattern: item.pattern,
          flags: item.flags || '',
          replacement: item.replacement
        });
      }
    } else {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`${fullPath} deve conter um objeto chave -> tradução.`);
      }
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value !== 'string') {
          throw new Error(`Valor inválido para chave "${key}" em ${fullPath}: esperado string.`);
        }
        exact[key] = value;
      }
    }

    filesLoaded.push(fileName);
  }

  return {
    locale,
    exact,
    patterns,
    stats: {
      filesLoaded,
      exactCount: Object.keys(exact).length,
      patternCount: patterns.length
    }
  };
}
