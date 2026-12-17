/**
 * Função autossuficiente injetada na janela do Antigravity via CDP.
 * IMPORTANTE: Não deve referenciar variáveis externas ao seu escopo,
 * pois é serializada com `.toString()` para envio via Runtime.evaluate.
 */
export function installAntigravityTranslator(config) {
  const GLOBAL_KEY = '__AGY_PTBR__';

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ok: false, reason: 'no-dom' };
  }

  // Se já existir uma instância anterior (ex.: recarga de dicionário), limpa antes
  if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].destroy === 'function') {
    try {
      window[GLOBAL_KEY].destroy();
    } catch {
      // Ignora erro ao limpar instância anterior
    }
  }

  const locale = config?.locale || 'pt-BR';
  const exactMap = config?.exact || {};
  const scanMode = Boolean(config?.scanMode);
  const enableShortcut = config?.enableShortcut !== false;

  // Compila padrões regex uma única vez
  const compiledPatterns = (config?.patterns || [])
    .map((p) => {
      try {
        return {
          regex: new RegExp(p.pattern, p.flags || ''),
          replacement: p.replacement
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  // Mapa case-insensitive para fallback seguro (apenas termos com >= 4 caracteres)
  const exactLowerMap = Object.create(null);
  const exactKeys = Object.keys(exactMap);
  for (let i = 0; i < exactKeys.length; i++) {
    const k = exactKeys[i];
    if (k.length >= 4) {
      const lower = k.toLowerCase();
      if (!exactLowerMap[lower]) {
        exactLowerMap[lower] = exactMap[k];
      }
    }
  }

  // Conjunto de valores já traduzidos (evita que o scanner colete traduções PT-BR como faltantes)
  const knownTranslations = new Set(Object.values(exactMap));
  const knownTranslationsLower = new Set(
    Object.values(exactMap).map((v) => String(v).toLowerCase())
  );

  const SKIP_TEXT_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'CODE',
    'PRE',
    'KBD',
    'SAMP',
    'VAR',
    'TEXTAREA',
    'INPUT',
    'SVG',
    'MATH',
    'CANVAS',
    'IFRAME',
    'VIDEO',
    'AUDIO'
  ]);

  const SKIP_ANCESTOR_SELECTORS = [
    'pre',
    'code',
    'kbd',
    '.monaco-editor',
    '.cm-editor',
    '.xterm',
    '[data-code-block]',
    '[data-testid="code-block"]',
    '[data-agy-ptbr-toast]'
  ];

  const SKIP_ATTR_ANCESTOR_SELECTORS = [
    '.monaco-editor',
    '.cm-editor',
    '.xterm',
    '[data-agy-ptbr-toast]'
  ];

  const TRANSLATABLE_ATTRS = [
    'placeholder',
    'data-placeholder',
    'title',
    'aria-label',
    'aria-description',
    'data-tooltip',
    'data-tip'
  ];

  const INSTANT_UI_SELECTORS = [
    '[role="tooltip"]',
    '[role="menu"]',
    '[role="listbox"]',
    '[role="dialog"]',
    '[data-radix-popper-content-wrapper]'
  ];

  const textMeta = new WeakMap();
  const attrMeta = new WeakMap();
  const observedRoots = new WeakSet();
  const observers = [];
  const missingMap = new Map();

  let enabled = true;
  let isApplying = false;
  let pendingRoots = new Set();
  let scheduledFlush = null;
  let textTranslatedCount = 0;
  let attrTranslatedCount = 0;

  function matchesAnySelector(el, selectors) {
    if (!el || typeof el.closest !== 'function') return false;
    for (let i = 0; i < selectors.length; i++) {
      try {
        if (el.closest(selectors[i])) return true;
      } catch {
        // Ignora seletores não suportados
      }
    }
    return false;
  }

  function isSkippedTextContainer(parentEl) {
    if (!parentEl || parentEl.nodeType !== 1) return true;
    if (SKIP_TEXT_TAGS.has(parentEl.tagName)) return true;
    if (parentEl.isContentEditable) return true;
    if (
      typeof parentEl.getAttribute === 'function' &&
      parentEl.getAttribute('role') === 'textbox'
    ) {
      return true;
    }
    return matchesAnySelector(parentEl, SKIP_ANCESTOR_SELECTORS);
  }

  function isSkippedAttrElement(el) {
    if (!el || el.nodeType !== 1) return true;
    return matchesAnySelector(el, SKIP_ATTR_ANCESTOR_SELECTORS);
  }

  function lookupTranslation(raw) {
    if (typeof raw !== 'string') return null;
    const match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match) return null;

    const leading = match[1];
    const core = match[2];
    const trailing = match[3];

    if (!core) return null;

    // 1. Busca exata direta
    if (Object.prototype.hasOwnProperty.call(exactMap, core)) {
      const translated = exactMap[core];
      if (translated === core) return null;
      return leading + translated + trailing;
    }

    // 2. Busca com espaços internos colapsados + normalização tipográfica (… -> ..., ’ -> ')
    const normalized = core.replace(/\s+/g, ' ');
    const asciiNormalized = normalized
      .replace(/\u2026/g, '...')
      .replace(/[\u2018\u2019]/g, "'");

    const variants =
      asciiNormalized !== normalized
        ? [normalized, asciiNormalized]
        : [normalized];

    for (let v = 0; v < variants.length; v++) {
      const candidate = variants[v];
      if (
        candidate !== core &&
        Object.prototype.hasOwnProperty.call(exactMap, candidate)
      ) {
        const translated = exactMap[candidate];
        if (translated === candidate) return null;
        return leading + translated + trailing;
      }
    }

    // 3. Fallback case-insensitive seguro (evita falhas por capitalização diferente em tooltips/menus)
    for (let v = 0; v < variants.length; v++) {
      const candidate = variants[v];
      if (candidate.length >= 4) {
        const lower = candidate.toLowerCase();
        if (exactLowerMap[lower]) {
          const translated = exactLowerMap[lower];
          if (translated.toLowerCase() !== lower) {
            return leading + translated + trailing;
          }
        }
      }
    }

    // 4. Padrões regex (textos dinâmicos — prioriza a ordem de especificidade dos padrões)
    for (let i = 0; i < compiledPatterns.length; i++) {
      const { regex, replacement } = compiledPatterns[i];
      for (let v = 0; v < variants.length; v++) {
        const candidate = variants[v];
        if (regex.test(candidate)) {
          const replaced = candidate.replace(regex, replacement);
          if (replaced !== candidate) {
            return leading + replaced + trailing;
          }
        }
      }
    }

    return null;
  }

  function looksLikeMissingUiCandidate(text) {
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (trimmed.length < 2 || trimmed.length > 260) return false;
    if (knownTranslations.has(trimmed) || knownTranslationsLower.has(trimmed.toLowerCase())) {
      return false;
    }
    // Precisa ter pelo menos 2 letras ASCII
    if (!/[A-Za-z]{2,}/.test(trimmed)) return false;
    // Ignora URLs, caminhos de arquivo, e-mails, código óbvio
    if (/^(https?:\/\/|file:\/\/|mailto:)/i.test(trimmed)) return false;
    if (/^([A-Za-z]:\\|\/[\w.-]+\/|~\/)/.test(trimmed)) return false;
    if (/[{}[\];<>]|=>|::/.test(trimmed)) return false;
    if (/^[0-9a-f]{7,64}$/i.test(trimmed)) return false;
    // Ignora strings com acentuação típica de PT-BR (provável conteúdo do usuário ou já traduzido)
    if (/[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(trimmed)) return false;
    return true;
  }

  function isInsideTooltipElement(el) {
    if (!el || el.nodeType !== 1) return false;
    return matchesAnySelector(el, ['[role="tooltip"]', '[data-radix-popper-content-wrapper]']);
  }

  function recordMissing(text, tagName, attrName, isTooltip) {
    if (!scanMode) return;
    if (!looksLikeMissingUiCandidate(text)) return;
    const key = text.replace(/\s+/g, ' ').trim();
    const existing = missingMap.get(key);
    if (existing) {
      existing.count += 1;
      if (isTooltip) existing.tooltip = true;
      if (attrName && !existing.attr) existing.attr = attrName;
    } else if (missingMap.size < 3000) {
      missingMap.set(key, {
        count: 1,
        tag: tagName || 'TEXT',
        attr: attrName || null,
        tooltip: Boolean(isTooltip || attrName === 'title' || attrName === 'data-tooltip' || attrName === 'data-tip')
      });
    }
  }

  function processTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    const parentEl = node.parentElement;
    if (isSkippedTextContainer(parentEl)) return;

    const current = node.nodeValue;
    if (!current || !current.trim()) return;

    const meta = textMeta.get(node);
    if (meta && meta.translated === current) {
      return;
    }

    const translated = lookupTranslation(current);
    if (translated !== null && translated !== current) {
      textMeta.set(node, {
        original: current,
        translated
      });
      node.nodeValue = translated;
      textTranslatedCount += 1;
    } else if (scanMode) {
      recordMissing(
        current,
        parentEl ? parentEl.tagName : 'TEXT',
        null,
        isInsideTooltipElement(parentEl)
      );
    }
  }

  function processElementAttributes(el) {
    if (!el || el.nodeType !== 1) return;
    if (isSkippedAttrElement(el)) return;

    for (let i = 0; i < TRANSLATABLE_ATTRS.length; i++) {
      const attr = TRANSLATABLE_ATTRS[i];
      if (!el.hasAttribute || !el.hasAttribute(attr)) continue;
      const current = el.getAttribute(attr);
      if (!current || !current.trim()) continue;

      let elAttrs = attrMeta.get(el);
      const existing = elAttrs ? elAttrs.get(attr) : null;
      if (existing && existing.translated === current) continue;

      const translated = lookupTranslation(current);
      if (translated !== null && translated !== current) {
        if (!elAttrs) {
          elAttrs = new Map();
          attrMeta.set(el, elAttrs);
        }
        elAttrs.set(attr, {
          original: current,
          translated
        });
        el.setAttribute(attr, translated);
        attrTranslatedCount += 1;
      } else if (scanMode) {
        recordMissing(current, el.tagName, attr, isInsideTooltipElement(el));
      }
    }
  }

  function walkAndTranslate(root) {
    if (!root || !enabled) return;

    const stack = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) continue;

      if (node.nodeType === 3) {
        processTextNode(node);
        continue;
      }

      if (node.nodeType === 1) {
        processElementAttributes(node);

        if (node.shadowRoot) {
          observeRoot(node.shadowRoot);
          stack.push(node.shadowRoot);
        }

        if (SKIP_TEXT_TAGS.has(node.tagName)) {
          continue;
        }
      }

      const children = node.childNodes;
      if (children && children.length > 0) {
        for (let i = children.length - 1; i >= 0; i--) {
          stack.push(children[i]);
        }
      }
    }
  }

  function walkAndRestore(root) {
    if (!root) return;

    const stack = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) continue;

      if (node.nodeType === 3) {
        const meta = textMeta.get(node);
        if (meta && node.nodeValue === meta.translated) {
          node.nodeValue = meta.original;
        }
        continue;
      }

      if (node.nodeType === 1) {
        const elAttrs = attrMeta.get(node);
        if (elAttrs) {
          elAttrs.forEach((meta, attrName) => {
            if (node.getAttribute(attrName) === meta.translated) {
              node.setAttribute(attrName, meta.original);
            }
          });
        }
        if (node.shadowRoot) {
          stack.push(node.shadowRoot);
        }
      }

      const children = node.childNodes;
      if (children && children.length > 0) {
        for (let i = children.length - 1; i >= 0; i--) {
          stack.push(children[i]);
        }
      }
    }
  }

  function flushPending() {
    scheduledFlush = null;
    if (!enabled || pendingRoots.size === 0) {
      pendingRoots.clear();
      return;
    }

    const rootsToProcess = Array.from(pendingRoots);
    pendingRoots.clear();

    isApplying = true;
    try {
      for (let i = 0; i < rootsToProcess.length; i++) {
        walkAndTranslate(rootsToProcess[i]);
      }
    } finally {
      isApplying = false;
    }
  }

  function scheduleNode(node) {
    if (!node || !enabled) return;
    // Tooltips, menus e diálogos são traduzidos imediatamente para evitar piscadas e garantir captura no scan
    if (node.nodeType === 1 && matchesAnySelector(node, INSTANT_UI_SELECTORS)) {
      isApplying = true;
      try {
        walkAndTranslate(node);
      } finally {
        isApplying = false;
      }
      return;
    }
    pendingRoots.add(node);
    if (scheduledFlush === null) {
      scheduledFlush = setTimeout(flushPending, 16);
    }
  }

  function observeRoot(root) {
    if (!root || observedRoots.has(root) || typeof MutationObserver !== 'function') {
      return;
    }
    observedRoots.add(root);

    const observer = new MutationObserver((mutations) => {
      if (!enabled || isApplying) return;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'characterData') {
          scheduleNode(m.target);
        } else if (m.type === 'attributes') {
          scheduleNode(m.target);
        } else if (m.type === 'childList') {
          for (let j = 0; j < m.addedNodes.length; j++) {
            scheduleNode(m.addedNodes[j]);
          }
        }
      }
    });

    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: TRANSLATABLE_ATTRS
    });

    observers.push(observer);
  }

  function showToast(message) {
    if (!document.body) return;
    const existing = document.querySelector('[data-agy-ptbr-toast]');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.setAttribute('data-agy-ptbr-toast', 'true');
    toast.textContent = message;
    toast.style.cssText = [
      'position: fixed',
      'right: 18px',
      'bottom: 18px',
      'z-index: 2147483647',
      'background: rgba(20, 22, 28, 0.94)',
      'color: #f4f6fb',
      'border: 1px solid rgba(255, 255, 255, 0.16)',
      'border-radius: 10px',
      'padding: 10px 14px',
      'font-family: system-ui, -apple-system, Segoe UI, sans-serif',
      'font-size: 13px',
      'box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35)',
      'pointer-events: none',
      'transition: opacity 0.25s ease'
    ].join(';');

    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 260);
    }, 2200);
  }

  function apply() {
    enabled = true;
    const root = document.body || document.documentElement;
    if (!root) return;
    isApplying = true;
    try {
      walkAndTranslate(root);
    } finally {
      isApplying = false;
    }
    observeRoot(root);
  }

  function restore() {
    enabled = false;
    if (scheduledFlush !== null) {
      clearTimeout(scheduledFlush);
      scheduledFlush = null;
    }
    pendingRoots.clear();

    const root = document.body || document.documentElement;
    if (!root) return;
    isApplying = true;
    try {
      walkAndRestore(root);
    } finally {
      isApplying = false;
    }
  }

  function toggle() {
    if (enabled) {
      restore();
      showToast('Antigravity: Inglês (Original)');
    } else {
      apply();
      showToast('Antigravity: Português (BR)');
    }
    return enabled;
  }

  function onKeyDown(event) {
    if (
      event.ctrlKey &&
      event.altKey &&
      event.shiftKey &&
      (event.key === 'L' || event.key === 'l')
    ) {
      event.preventDefault();
      toggle();
    }
  }

  function getMissing() {
    const out = {};
    const sortedKeys = Array.from(missingMap.keys()).sort((a, b) => {
      const diff = (missingMap.get(b)?.count || 0) - (missingMap.get(a)?.count || 0);
      return diff !== 0 ? diff : a.localeCompare(b);
    });
    for (let i = 0; i < sortedKeys.length; i++) {
      const k = sortedKeys[i];
      out[k] = {
        translation: '',
        ...missingMap.get(k)
      };
    }
    return out;
  }

  function getStats() {
    return {
      locale,
      enabled,
      scanMode,
      exactEntries: Object.keys(exactMap).length,
      patternEntries: compiledPatterns.length,
      textTranslatedCount,
      attrTranslatedCount,
      missingCount: missingMap.size
    };
  }

  function destroy() {
    restore();
    for (let i = 0; i < observers.length; i++) {
      try {
        observers[i].disconnect();
      } catch {
        // Ignora
      }
    }
    observers.length = 0;
    if (enableShortcut) {
      window.removeEventListener('keydown', onKeyDown, true);
    }
    delete window[GLOBAL_KEY];
  }

  if (enableShortcut) {
    window.addEventListener('keydown', onKeyDown, true);
  }

  const api = {
    apply,
    restore,
    toggle,
    destroy,
    getMissing,
    getStats,
    translateText: lookupTranslation
  };

  window[GLOBAL_KEY] = api;

  if (document.body) {
    apply();
  } else {
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        if (enabled) apply();
      },
      { once: true }
    );
  }

  return {
    ok: true,
    stats: getStats()
  };
}

/**
 * Monta o código JavaScript pronto para ser injetado via CDP.
 */
export function buildInjectionScript(config) {
  return `(${installAntigravityTranslator.toString()})(${JSON.stringify(config)});`;
}
