# Tradução PT-BR para Google Antigravity

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
![Node.js](https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen.svg)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-success.svg)

Tradutor **não-destrutivo**, **open-source** e **zero-dependências** para traduzir em tempo real a interface do **Google Antigravity Desktop (2.x)** para **Português do Brasil (PT-BR)**.

> Testado no **Google Antigravity 2.39.0 e 2.40.0** (Windows 11 com Controle Inteligente de Aplicativos / Smart App Control ativado).

---

## Principais Recursos

- **Não modifica a instalação do Antigravity:** nenhum arquivo interno (`app.asar`) é alterado — sobrevive a atualizações do aplicativo.
- **Compatível com Windows 11 Smart App Control:** usa apenas binários oficialmente assinados (`Antigravity.exe`, `conhost.exe` e `node.exe`).
- **Fixável na Barra de Tarefas:** funciona com o ícone oficial do Antigravity e sem abrir janela preta de terminal.
- **Reversível instantaneamente:** pressione **`Ctrl + Alt + Shift + L`** dentro do Antigravity para alternar entre **Português (BR)** e **Inglês (Original)** sem reiniciar.
- **Seguro para código e conversas:** ignora blocos `<pre>`, `<code>`, editores (`.monaco-editor`, `.xterm`), inputs e mensagens do chat, traduzindo apenas a interface, tooltips e placeholders.
- **Mais de 935 termos + 117 padrões dinâmicos** em [dictionaries/pt-BR/](dictionaries/pt-BR/) — cobrindo barra lateral, configurações completas, atalhos de teclado, modelos/uso, voz, navegador integrado, controle remoto, automações (incluindo horários 24h), personalizações, saudações e Swarm Board.
- **Modo Coletor (`npm run scan`):** detecta automaticamente textos novos em futuras versões do Antigravity para facilitar atualizações da comunidade.

---

## Requisitos

- **Windows 10/11** (também funciona via CLI no macOS/Linux)
- **Node.js 22 ou superior** — [baixar em nodejs.org](https://nodejs.org)
- **Google Antigravity Desktop** instalado

---

## Instalação Rápida (Windows — 1 clique)

1. Baixe este repositório (clique em **Code → Download ZIP** e extraia em uma pasta fixa, ex.: `Documentos\antigravity-ptbr`) ou clone com Git:
   ```powershell
   git clone https://github.com/joaomesquita/antigravity-ptbr.git
   ```
2. Dê duplo clique em **`Instalar-PTBR.bat`** (ou rode `npm run criar-atalho` no terminal).
3. Para fixar na **Barra de Tarefas**:
   - Desfixe o ícone antigo do Antigravity da Barra de Tarefas (se existir);
   - Clique com o botão direito em **`Antigravity (PT-BR)` na Área de Trabalho** → *Mostrar mais opções* → **Fixar na barra de tarefas**.
4. **Feche o Antigravity completamente** uma única vez (inclusive clicando com o botão direito no ícone dele na bandeja do Windows, perto do relógio → *Quit/Sair*).
5. Pronto! Abra pelo ícone fixado na Barra de Tarefas — o Antigravity já abrirá em Português (BR) automaticamente toda vez.

### Para desinstalar
Dê duplo clique em **`Desinstalar-PTBR.bat`** (ou rode `npm run remover-automatico`). O sentinela é encerrado e removido da inicialização do Windows, e o Antigravity volta 100% ao inglês original.

---

## Como funciona (Segurança e Transparência)

Este projeto **não usa pacotes de terceiros** (`0` dependências no `package.json`) e **não faz conexões com a internet**:

1. O atalho `Antigravity (PT-BR)` abre o executável oficial `Antigravity.exe` passando a flag padrão do Chromium/Electron `--remote-debugging-port=9222` (escutando apenas em `127.0.0.1`, **sem** `--remote-allow-origins=*`, protegendo contra páginas web externas).
2. Um sentinela leve (`node src/cli.mjs watch`) roda silenciosamente em segundo plano usando `conhost.exe --headless` (assinado pela Microsoft). Ele verifica apenas `127.0.0.1:9222` localmente; quando o Antigravity abre, injeta o script de tradução no DOM via Chrome DevTools Protocol (CDP).
3. O script injetado usa `MutationObserver` + `WeakMap` para traduzir a interface em tempo real e permitir restauração exata ao idioma original a qualquer momento.

> **Limitação conhecida:** menus de contexto nativos do sistema operacional renderizados fora do DOM pelo processo principal do Electron (como o menu de botão direito *Close Tab* em abas de terminal) permanecem em inglês justamente porque esta ferramenta não altera os binários internos do Antigravity.

---

## Comandos da CLI

| Comando | Descrição |
| --- | --- |
| `npm run criar-atalho` | Cria o atalho PT-BR e ativa o sentinela automático no Windows |
| `npm run remover-automatico` | Encerra e remove o sentinela da inicialização do Windows |
| `npm start` | Abre o Antigravity em PT-BR diretamente pelo terminal (sem instalar sentinela) |
| `npm run attach` | Reconecta e reaplica a tradução em um Antigravity já aberto com CDP |
| `npm run watch` | Inicia o sentinela contínuo no terminal |
| `npm run scan` | Ativa o modo coletor e exporta textos faltantes em `missing-strings.json` |
| `npm run doctor` | Diagnóstico completo (Node, dicionários, executável e status do CDP) |
| `npm run revert` | Restaura o idioma original (Inglês) nas janelas abertas |
| `npm test` | Executa todos os testes automatizados e valida os dicionários |

### Atalho dentro do Antigravity
- **`Ctrl + Alt + Shift + L`**: alterna instantaneamente entre **Português (BR)** e **Inglês (Original)**.

### Caminho personalizado do executável (opcional)
Se o Antigravity estiver instalado em uma pasta fora do padrão, crie `antigravity-ptbr.config.json` na raiz do projeto:
```json
{
  "executablePath": "C:\\Caminho\\Para\\Antigravity.exe"
}
```

---

## Como contribuir

Encontrou um texto novo em inglês após uma atualização do Antigravity? Veja [CONTRIBUTING.md](CONTRIBUTING.md) para aprender como usar o modo `npm run scan` e enviar um Pull Request!

## Licença

Distribuído sob a licença [MIT](LICENSE). Este é um projeto independente da comunidade e não possui afiliação oficial com o Google.
