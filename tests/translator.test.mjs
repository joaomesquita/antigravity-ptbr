import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDictionary } from '../src/dictionary.mjs';
import { parseArgs } from '../src/config.mjs';
import { filterUiTargets } from '../src/cdp.mjs';
import { installAntigravityTranslator, buildInjectionScript } from '../src/injected/translator.mjs';

/**
 * Cria um DOM mínimo em memória para testar o motor de tradução sem depender de navegador.
 */
function createMockDom() {
  class MockNode {
    constructor(nodeType) {
      this.nodeType = nodeType;
      this.parentElement = null;
      this.childNodes = [];
    }
  }

  class MockText extends MockNode {
    constructor(value) {
      super(3);
      this.nodeValue = value;
    }
  }

  class MockElement extends MockNode {
    constructor(tagName, attrs = {}) {
      super(1);
      this.tagName = tagName.toUpperCase();
      this.attributes = new Map(Object.entries(attrs));
      this.classList = new Set(
        (attrs.class || '')
          .split(/\s+/)
          .filter(Boolean)
      );
      this.isContentEditable = attrs.contenteditable === 'true' || attrs.contenteditable === '';
      this.shadowRoot = null;
      this.style = {};
    }

    appendChild(child) {
      child.parentElement = this;
      this.childNodes.push(child);
      return child;
    }

    hasAttribute(name) {
      return this.attributes.has(name);
    }

    getAttribute(name) {
      return this.attributes.has(name) ? this.attributes.get(name) : null;
    }

    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }

    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.childNodes.indexOf(this);
      if (idx >= 0) this.parentElement.childNodes.splice(idx, 1);
      this.parentElement = null;
    }

    matches(selector) {
      if (selector.startsWith('.')) {
        return this.classList.has(selector.slice(1));
      }
      if (selector.startsWith('[') && selector.endsWith(']')) {
        const inner = selector.slice(1, -1);
        const [attr, val] = inner.split('=');
        if (!this.hasAttribute(attr)) return false;
        if (val === undefined) return true;
        return this.getAttribute(attr) === val.replace(/^"|"$/g, '');
      }
      return this.tagName === selector.toUpperCase();
    }

    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.nodeType === 1 && cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
  }

  const body = new MockElement('body');
  const listeners = new Map();

  const mockWindow = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    }
  };

  const mockDocument = {
    body,
    documentElement: body,
    readyState: 'complete',
    createElement: (tag) => new MockElement(tag),
    querySelector: () => null,
    addEventListener: () => {}
  };

  return { MockElement, MockText, body, mockWindow, mockDocument };
}

test('loadDictionary carrega e valida todos os dicionários PT-BR', () => {
  const dict = loadDictionary('pt-BR');
  assert.equal(dict.locale, 'pt-BR');
  assert.ok(dict.stats.exactCount > 100, 'Deve carregar mais de 100 termos exatos');
  assert.ok(dict.stats.patternCount > 10, 'Deve carregar padrões regex dinâmicos');
  assert.equal(dict.exact['New Conversation'], 'Nova Conversa');
  assert.equal(dict.exact['Settings'], 'Configurações');
});

test('parseArgs interpreta comandos e flags corretamente', () => {
  const res = parseArgs([
    'node',
    'cli.mjs',
    'scan',
    '--port',
    '9333',
    '--verbose',
    '--poll',
    '1500'
  ]);
  assert.equal(res.command, 'scan');
  assert.equal(res.options.port, 9333);
  assert.equal(res.options.verbose, true);
  assert.equal(res.options.pollMs, 1500);

  const watchRes = parseArgs(['node', 'cli.mjs', 'watch', '--port', '9222']);
  assert.equal(watchRes.command, 'watch');
  assert.equal(watchRes.options.port, 9222);

  const installRes = parseArgs(['node', 'cli.mjs', 'install']);
  assert.equal(installRes.command, 'install');

  const uninstallRes = parseArgs(['node', 'cli.mjs', 'uninstall']);
  assert.equal(uninstallRes.command, 'uninstall');
});

test('filterUiTargets mantém apenas janelas/webviews válidas de UI', () => {
  const targets = [
    { id: '1', type: 'page', title: 'Antigravity', url: 'app://index.html', webSocketDebuggerUrl: 'ws://1' },
    { id: '2', type: 'page', title: 'DevTools', url: 'devtools://devtools/bundled/inspector.html', webSocketDebuggerUrl: 'ws://2' },
    { id: '3', type: 'service_worker', title: 'SW', url: 'app://sw.js', webSocketDebuggerUrl: 'ws://3' },
    { id: '4', type: 'webview', title: 'Panel', url: 'app://panel.html', webSocketDebuggerUrl: 'ws://4' },
    { id: '5', type: 'page', title: 'Splash', url: 'data:text/html,<html></html>', webSocketDebuggerUrl: 'ws://5' }
  ];
  const filtered = filterUiTargets(targets);
  assert.deepEqual(
    filtered.map((t) => t.id),
    ['1', '4']
  );
});

test('motor de tradução traduz UI, protege código/inputs, suporta Shadow DOM e restaura inglês', () => {
  const dict = loadDictionary('pt-BR');
  const { MockElement, MockText, body, mockWindow, mockDocument } = createMockDom();

  // Botão normal com espaços preservados
  const btn = new MockElement('button');
  const btnText = new MockText('  New Conversation  ');
  btn.appendChild(btnText);
  body.appendChild(btn);

  // Texto dinâmico (regex)
  const badge = new MockElement('span');
  const badgeText = new MockText('3 files changed');
  badge.appendChild(badgeText);
  body.appendChild(badge);

  // Saudação dinâmica da tela de Nova Conversa (com nome acentuado e apóstrofo curvo Unicode)
  const greeting = new MockElement('h1');
  const greetingText = new MockText('Good to see you, João. What\u2019s next?');
  greeting.appendChild(greetingText);
  body.appendChild(greeting);

  // Texto com reticências Unicode (…)
  const sshBtn = new MockElement('button');
  const sshText = new MockText('Connect to SSH Host\u2026');
  sshBtn.appendChild(sshText);
  body.appendChild(sshBtn);

  // Horários 12h AM/PM convertidos para 24h (padrão BR)
  const timeAm = new MockElement('span');
  const timeAmText = new MockText('9:00 AM');
  timeAm.appendChild(timeAmText);
  body.appendChild(timeAm);

  const timePm = new MockElement('span');
  const timePmText = new MockText('2:30 PM');
  timePm.appendChild(timePmText);
  body.appendChild(timePm);

  // Input com placeholder traduzível, tooltip via data-tooltip e fallback case-insensitive
  const input = new MockElement('input', {
    placeholder: 'Ask anything...',
    'aria-label': 'Search conversations',
    'data-tooltip': 'check for updates'
  });
  body.appendChild(input);

  // Tooltip dinâmico (role="tooltip") não traduzido para validar coleta com flag tooltip: true
  const tooltipEl = new MockElement('div', { role: 'tooltip' });
  tooltipEl.appendChild(new MockText('Toggle auxiliary inspector panel for active agent'));
  body.appendChild(tooltipEl);

  // Descrição longa de configuração (entre 100 e 260 caracteres) para validar coleta
  const descEl = new MockElement('p');
  descEl.appendChild(
    new MockText(
      'Controls whether the desktop application automatically verifies and downloads background stability patches for your active workspaces.'
    )
  );
  body.appendChild(descEl);

  // Bloco de código que NÃO deve ser traduzido
  const pre = new MockElement('pre');
  const code = new MockElement('code');
  const codeText = new MockText('Settings');
  code.appendChild(codeText);
  pre.appendChild(code);
  body.appendChild(pre);

  // Editor Monaco que NÃO deve ser traduzido
  const monaco = new MockElement('div', { class: 'monaco-editor' });
  const monacoSpan = new MockElement('span');
  const monacoText = new MockText('Save');
  monacoSpan.appendChild(monacoText);
  monaco.appendChild(monacoSpan);
  body.appendChild(monaco);

  // Shadow DOM aberto
  const host = new MockElement('div');
  const shadow = new MockElement('div');
  const shadowBtn = new MockElement('button');
  const shadowText = new MockText('Scheduled Tasks');
  shadowBtn.appendChild(shadowText);
  shadow.appendChild(shadowBtn);
  host.shadowRoot = shadow;
  body.appendChild(host);

  // Texto não traduzido para o coletor (scanMode) + URL que deve ser ignorada pelo coletor
  const unknownEl = new MockElement('span');
  unknownEl.appendChild(new MockText('Workspace Telemetry Panel'));
  body.appendChild(unknownEl);

  const urlEl = new MockElement('a');
  urlEl.appendChild(new MockText('https://antigravity.google/docs'));
  body.appendChild(urlEl);

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  globalThis.window = mockWindow;
  globalThis.document = mockDocument;

  try {
    const res = installAntigravityTranslator({
      locale: dict.locale,
      exact: dict.exact,
      patterns: dict.patterns,
      scanMode: true,
      enableShortcut: true
    });

    assert.equal(res.ok, true);
    assert.equal(btnText.nodeValue, '  Nova Conversa  ');
    assert.equal(badgeText.nodeValue, '3 arquivos alterados');
    assert.equal(greetingText.nodeValue, 'Que bom ver você, João. O que vamos fazer agora?');
    assert.equal(sshText.nodeValue, 'Conectar a um Host SSH...');
    assert.equal(timeAmText.nodeValue, '09:00');
    assert.equal(timePmText.nodeValue, '14:30');
    assert.equal(input.getAttribute('placeholder'), 'Pergunte qualquer coisa...');
    assert.equal(input.getAttribute('aria-label'), 'Pesquisar conversas');
    assert.equal(input.getAttribute('data-tooltip'), 'Verificar Atualizações');
    assert.equal(shadowText.nodeValue, 'Tarefas Agendadas');

    // Proteção de código / Monaco
    assert.equal(codeText.nodeValue, 'Settings');
    assert.equal(monacoText.nodeValue, 'Save');

    // Coletor de strings faltantes (incluindo tooltips e descrições longas de configurações)
    const missing = mockWindow.__AGY_PTBR__.getMissing();
    assert.ok(missing['Workspace Telemetry Panel'], 'Deve coletar string de UI não traduzida');
    assert.equal(
      missing['Toggle auxiliary inspector panel for active agent']?.tooltip,
      true,
      'Deve marcar textos vindos de role="tooltip"'
    );
    assert.ok(
      missing[
        'Controls whether the desktop application automatically verifies and downloads background stability patches for your active workspaces.'
      ],
      'Deve coletar descrições longas de configurações (até 260 caracteres)'
    );
    assert.equal(missing['https://antigravity.google/docs'], undefined, 'Não deve coletar URLs');

    // Reversão completa para Inglês original
    mockWindow.__AGY_PTBR__.restore();
    assert.equal(btnText.nodeValue, '  New Conversation  ');
    assert.equal(badgeText.nodeValue, '3 files changed');
    assert.equal(input.getAttribute('placeholder'), 'Ask anything...');
    assert.equal(input.getAttribute('aria-label'), 'Search conversations');
    assert.equal(input.getAttribute('data-tooltip'), 'check for updates');
    assert.equal(shadowText.nodeValue, 'Scheduled Tasks');

    // Reaplicação
    mockWindow.__AGY_PTBR__.apply();
    assert.equal(btnText.nodeValue, '  Nova Conversa  ');

    // Limpeza
    mockWindow.__AGY_PTBR__.destroy();
    assert.equal(mockWindow.__AGY_PTBR__, undefined);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test('buildInjectionScript gera JavaScript sintaticamente válido', () => {
  const dict = loadDictionary('pt-BR');
  const script = buildInjectionScript({
    locale: dict.locale,
    exact: dict.exact,
    patterns: dict.patterns,
    scanMode: false
  });
  assert.ok(script.includes('installAntigravityTranslator'));
  // Valida que compila como função JS válida
  assert.doesNotThrow(() => new Function(script));
});
