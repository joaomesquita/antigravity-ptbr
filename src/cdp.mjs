/**
 * Cliente mínimo e zero-dependências para Chrome DevTools Protocol (CDP),
 * usando `fetch` e `WebSocket` nativos do Node.js 22+.
 */

export function assertRuntimeSupport() {
  if (typeof fetch !== 'function' || typeof WebSocket !== 'function') {
    throw new Error(
      `Node.js ${process.version} não possui fetch/WebSocket nativos. Use Node.js 22 ou superior.`
    );
  }
}

/**
 * Consulta metadados do endpoint CDP (/json/version).
 * Retorna null se a porta não estiver respondendo.
 */
export async function getCdpVersion(port, timeoutMs = 1500) {
  assertRuntimeSupport();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: controller.signal
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Lista todos os targets disponíveis no endpoint CDP (/json/list).
 */
export async function listCdpTargets(port, timeoutMs = 2000) {
  assertRuntimeSupport();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ao consultar /json/list`);
    }
    const list = await res.json();
    return Array.isArray(list) ? list : [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Filtra apenas targets que contêm interface do Antigravity (janelas, painéis, webviews).
 */
export function filterUiTargets(targets) {
  return targets.filter((t) => {
    if (!t || !t.webSocketDebuggerUrl) return false;
    const type = String(t.type || '').toLowerCase();
    if (type !== 'page' && type !== 'webview' && type !== 'iframe') return false;
    const url = String(t.url || '');
    if (url.startsWith('devtools://')) return false;
    if (url.startsWith('chrome-extension://')) return false;
    if (url.startsWith('data:')) return false;
    if (url === 'about:blank' && !t.title) return false;
    return true;
  });
}

/**
 * Aguarda até o endpoint CDP responder ou estourar o timeout.
 */
export async function waitForCdp(port, timeoutMs = 15000, intervalMs = 400) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const version = await getCdpVersion(port, 1000);
    if (version) return version;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return null;
}

/**
 * Sessão WebSocket CDP para um target específico.
 */
export class CdpSession {
  constructor(wsUrl, targetInfo = {}) {
    this.wsUrl = wsUrl;
    this.targetInfo = targetInfo;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
    this.onCloseCallback = null;
  }

  connect(timeoutMs = 5000) {
    assertRuntimeSupport();
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;

      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          // Ignora
        }
        reject(new Error(`Timeout ao conectar WebSocket CDP: ${this.wsUrl}`));
      }, timeoutMs);

      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(this);
      });

      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        if (ws.readyState !== WebSocket.OPEN) {
          reject(new Error(`Erro ao abrir WebSocket CDP: ${err?.message || 'falha de conexão'}`));
        }
      });

      ws.addEventListener('message', (event) => {
        let msg;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej, timer: reqTimer } = this.pending.get(msg.id);
          clearTimeout(reqTimer);
          this.pending.delete(msg.id);
          if (msg.error) {
            rej(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
          } else {
            res(msg.result);
          }
        }
      });

      ws.addEventListener('close', () => {
        this.closed = true;
        for (const [, pending] of this.pending.entries()) {
          clearTimeout(pending.timer);
          pending.reject(new Error('Conexão CDP encerrada.'));
        }
        this.pending.clear();
        if (this.onCloseCallback) {
          this.onCloseCallback();
        }
      });
    });
  }

  send(method, params = {}, timeoutMs = 8000) {
    if (!this.ws || this.closed || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`Sessão CDP não está aberta para ${method}.`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout aguardando resposta CDP para ${method}`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: false
    });
    if (result?.exceptionDetails) {
      const desc =
        result.exceptionDetails.exception?.description ||
        result.exceptionDetails.text ||
        'Erro ao executar script na página';
      throw new Error(desc);
    }
    return result?.result?.value;
  }

  close() {
    this.closed = true;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignora
      }
    }
  }
}
