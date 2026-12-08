# Quadros — versão HTML + JavaScript + Node (banco SQLite)

Mesma ideia do Quadros (boards Kanban, hierarquia Epic → Feature → User Story → Task/Bug, campos personalizados, Gantt), reescrita sem frameworks:

- **Frontend:** HTML, CSS e JavaScript puros (`public/`), sem build.
- **Backend:** Node.js sem dependências (`server/`), usando apenas módulos nativos.
- **Banco:** SQLite embutido do Node (`node:sqlite`), um único arquivo (`dados/quadros.db`). Não precisa instalar PostgreSQL nem Docker.

Requisito: **Node 22.5 ou superior**.

## Como rodar

```bash
cd quadros-js
npm start
```

Abra http://localhost:3000 — **sem tela de login**: tudo abre direto como administrador. (Para reativar o login e os perfis por usuário, inicie com `AUTENTICACAO=ligada npm start`.) No primeiro start é criado o administrador (padrão `admin@exemplo.com` / `troque-esta-senha`) e os campos padrão do sistema (Prioridade, Story points, Data de início, Data de entrega). **Nenhum card de exemplo é criado.**

Variáveis de ambiente: `PORT` (3000), `DB_FILE` (`dados/quadros.db`), `ADMIN_EMAIL`, `ADMIN_SENHA`, `ADMIN_NOME` (usadas só na primeira execução), `NODE_ENV=production` (cookie `Secure`; use atrás de HTTPS).

Backup: copie o arquivo `dados/quadros.db` (com o servidor parado).

## O que tem

- Sem login por padrão; modo opcional `AUTENTICACAO=ligada` com senha (scrypt), sessão por cookie HttpOnly e limite de tentativas.
- Perfis **Administrador / Membro / Leitor**, validados **no servidor** em toda operação.
- **Página inicial (Início)** com a seção "Meus cards": os cards em que a pessoa atual é responsável, em todos os boards, agrupados por status, com prazo e atraso em destaque. Usa o usuário da sessão (`eu`); hoje, sem login, é o administrador, e ao ligar o login (`AUTENTICACAO=ligada`) passa a mostrar os cards de cada pessoa automaticamente.
- Boards com colunas configuráveis (WIP e categoria de status), níveis Epic/Feature/User Story, cards com filhos expansíveis, backlog em árvore, lista, filtros e busca global.
- Detalhe do card: comentários, histórico, campos, responsáveis, exclusão com escolha (excluir filhos ou desvinculá-los).
- Campos personalizados por tipo (matriz), obrigatórios, ocultar por board, exclusão lógica (somente admin), fórmulas.
- **Gantt** (Epics e Features / Projeto), datas de Epic e Feature calculadas, arrastar/redimensionar barras, atrasos em destaque.
- Administração de usuários (somente admin).

## Testes

```bash
npm test                      # 7 testes de API (node:test), banco em memória
```

Teste de navegador (opcional, precisa do pacote `playwright`): veja o cabeçalho de `tests/e2e-navegador.cjs`.

## Estrutura

```
server/dominio.js   regras puras (hierarquia, permissões, validação de valores)
server/servico.js   casos de uso com permissões, transações e histórico
server/db.js        esquema SQLite, senhas (scrypt), seed idempotente
server/index.js     servidor HTTP, sessão, rotas /api, arquivos estáticos, cabeçalhos de segurança
public/             index.html, app.js, estilo.css, entrar.html/js
tests/              testes de API e de navegador
```

Cada escrita na API devolve o estado atualizado (`estado`), então a tela nunca fica fora de sincronia com o banco.

## Pendências

Raias (swimlanes), dependências (setas) no Gantt, editor rico de descrição, anexos de arquivos, regras/automações.
