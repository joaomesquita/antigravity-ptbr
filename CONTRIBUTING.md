# Contribuindo com a Tradução PT-BR para Google Antigravity

Toda contribuição é muito bem-vinda! Como o Google Antigravity recebe atualizações frequentes, a comunidade pode manter a tradução sempre completa e natural em Português do Brasil.

## Como adicionar novas traduções

### 1. Capture os textos novos automaticamente
Com o Antigravity aberto pelo atalho PT-BR (porta CDP ativa), rode na pasta do projeto:

```powershell
npm run scan
```

Navegue pelas telas, menus, tooltips e configurações que ainda aparecerem em inglês. Os textos detectados serão salvos localmente em `missing-strings.json`.

> **Privacidade:** Nunca faça commit do arquivo `missing-strings.json`! Ele pode conter nomes dos seus projetos ou seu e-mail capturados da tela (já está listado no `.gitignore`).

### 2. Adicione as traduções no arquivo certo
Os dicionários ficam organizados em `dictionaries/pt-BR/`:

| Arquivo | O que vai aqui |
| --- | --- |
| `sidebar.json` | Barra lateral, projetos, conversas, menus, painel Swarm |
| `settings.json` | Telas de Configurações, descrições, permissões, modelos, voz, feedback |
| `chat.json` | Chat, botões de ação, tooltips do compositor, esforço de raciocínio |
| `shortcuts.json` | Nomes dos comandos da tela de Atalhos de Teclado |
| `common.json` | Botões e termos genéricos reutilizados em várias telas |
| `patterns.json` | Expressões regulares (regex) para textos dinâmicos (contadores, horários, porcentagens) |

### 3. Diretrizes de tradução
- Use **Português do Brasil natural e direto**, mantendo termos técnicos amplamente usados em inglês quando fizer mais sentido (`Tokens`, `MCP`, `API`, `Sandbox`, `Swarm`, `Pull Requests`, `Prompt`).
- **Não traduza** nomes de modelos (`Gemini`, `Claude`, `GPT`), nomes de teclas (`Ctrl`, `Shift`, `Alt`, `Enter`) nem extensões/nomes de arquivos.
- Para textos dinâmicos com números ou variáveis (ex.: `5m ago`, `94% left`), adicione uma regra em `dictionaries/pt-BR/patterns.json` em vez de traduzir cada número manualmente.

### 4. Valide antes de abrir o Pull Request
Execute os testes automatizados para garantir que todos os JSONs e regexes estão válidos:

```powershell
npm test
```

Depois, abra seu Pull Request descrevendo em qual versão do Antigravity (ex.: `2.39.0`) e em qual tela os termos foram encontrados!
