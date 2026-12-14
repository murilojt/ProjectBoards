# Quadros

Sistema web de gestão de cards em boards (estilo Kanban) com hierarquia **Epic → Feature → User Story → Task / Bug** e campos personalizáveis por tipo. Interface em português do Brasil.

**Stack:** Next.js 15 (App Router) · TypeScript · PostgreSQL + Prisma · Auth.js · Tailwind CSS · dnd-kit · Zod · Vitest · Playwright.

## Como rodar localmente

Pré-requisitos: Node 20+ e PostgreSQL 14+ (ou Docker).

```bash
# 1. dependências
npm install

# 2. banco de dados (opção Docker; ou use um Postgres seu e ajuste DATABASE_URL)
docker compose up -d

# 3. variáveis de ambiente
cp .env.example .env        # edite AUTH_SECRET, ADMIN_EMAIL e ADMIN_SENHA

# 4. cria as tabelas e o primeiro administrador + campos padrão do sistema
npm run setup

# 5. sobe o sistema
npm run dev                 # http://localhost:3000
```

Em produção: `npm run build && npm start`.

### Variáveis de ambiente

| Variável | Para quê |
|---|---|
| `DATABASE_URL` | Conexão PostgreSQL |
| `AUTH_SECRET` | Segredo das sessões (gere com `openssl rand -base64 32`) |
| `ADMIN_NOME`, `ADMIN_EMAIL`, `ADMIN_SENHA` | Primeiro administrador, criado por `npm run db:seed` |
| `STORAGE_DIR` | (opcional) pasta dos anexos; padrão `./storage` |

### Como criar o primeiro administrador

Defina `ADMIN_EMAIL`/`ADMIN_SENHA` no `.env` e rode `npm run db:seed` (ou `npm run setup`). O comando é idempotente: se o e-mail já existe, nada é alterado. Depois, entre em `/entrar` e crie outros usuários em **Administração → Usuários**.

Não há dados de exemplo: você cria boards e cards manualmente. O seed só garante o administrador e os campos padrão do sistema (Status, Responsável, Prioridade, Story points).

## Testes

```bash
npm test                    # Vitest: regras de negócio (hierarquia, permissões, campos obrigatórios, fórmulas, progresso)
npm run build && npm run e2e  # Playwright: fluxos principais (usa a porta 3100)
```

Os testes de serviço usam o banco do `.env` e limpam o que criam (prefixos `zt-`/`zc-`).
Se o Chromium do Playwright já estiver instalado em outro caminho, defina `CHROMIUM_PATH`.

## Estrutura

```
prisma/              schema, migrações e seed
src/server/domain/   regras puras: hierarquia, permissões, progresso, fórmulas, valores
src/server/services/ casos de uso (validam permissão e regras; únicos que tocam no banco)
src/server/actions*  Server Actions chamadas pela UI (sempre delegam aos serviços)
src/app/             páginas (App Router) e rotas de API (auth, busca, anexos)
src/components/      UI: board, detalhe do card, campos, backlog, layout
tests/               unit (Vitest) e e2e (Playwright)
```

## Permissões

| Papel | Pode |
|---|---|
| Administrador | tudo: campos (criar/editar/excluir), formulários por tipo, usuários, boards |
| Membro | criar/editar cards, comentar, mover, mostrar/ocultar campos nos boards onde participa |
| Leitor | somente visualizar |

As regras são validadas nos serviços (backend), não só escondidas na interface. A exclusão de campos exige administrador e é *soft delete* (os valores preenchidos são apagados).

## Regras de negócio

- Pai de cada tipo: Feature→Epic, User Story→Feature, Task/Bug→User Story (Bug pode ficar solto). Pai e filho precisam estar no **mesmo board** (a regra está isolada em `src/server/domain/hierarchy.ts`).
- Mover o card entre colunas altera o status e registra no histórico. Coluna com WIP excedido fica destacada em vermelho.
- Campo obrigatório bloqueia a criação do card, com mensagem clara. Campos ocultos em um board não são exigidos nele.
- Campos padrão do sistema aparecem em todos os boards (atuais e futuros) e podem ser ocultados por board.

## Pendências / próximos passos

- Raias (swimlanes) e dependências entre tasks no Gantt (setas) ainda não implementadas.
- Abas "Regras e automações" e "Permissões" do board: "em breve".
- Descrição do card usa texto simples (editor rico fica para uma próxima versão).
- Empacotamento desktop (Tauri/Electron) não iniciado.
- SSO: basta adicionar providers em `src/server/auth/config.ts`.

## Demonstração em arquivo único (sem servidor)

`docs/index.html` é uma versão autocontida (HTML + JavaScript puro, dados no `localStorage`) com o board **Delivery SAP** (projetos reais carregados dos cronogramas). Basta abrir o arquivo no navegador, ou publicá-lo no GitHub Pages. Use o seletor **Perfil (demonstração)** na barra lateral para alternar entre Administrador, Membro e Leitor. Não substitui o sistema completo: não há login real nem anexos.

## Visão Gantt

Aba **Gantt** no board, em dois modos:

- Visão única (no `quadros-js` e na demo): todos os cards em hierarquia (Initiative › Epic › Feature › User Story › Task/Bug), com filtro por **Initiative / Epic** no topo para ver só um projeto.

Datas vêm dos campos padrão **Data de início** e **Data de entrega** (criados pelo `npm run db:seed`; rode-o novamente em bancos existentes). Epic e Feature têm as datas **calculadas** a partir dos filhos. Arraste a barra de Story/Task para mover, ou a ponta para redimensionar; itens sem datas mostram "definir datas". Itens **em atraso** (Story/Task não concluídos com entrega anterior a hoje) ficam em vermelho listrado, com ⚠, linha rosada, "N dias de atraso" e contagem nos itens pai. Zoom Semana/Mês/Trimestre, botão Hoje e Expandir/Recolher tudo. A demo (`docs/index.html`) tem a mesma visão.

## Versão HTML + JavaScript + Node (`quadros-js/`)

Reescrita sem frameworks: frontend em HTML/JS puro, servidor Node sem dependências e banco SQLite embutido (arquivo único, sem PostgreSQL). Veja `quadros-js/README.md` (`cd quadros-js && npm start`). A versão Next.js/PostgreSQL desta raiz foi mantida para comparação e pode ser removida quando a nova for adotada.

A demo (`docs/index.html`) também tem **Importar cards** (planilha Excel `.xlsx` com modelo para baixar): lê e gera o arquivo direto no navegador, sem servidor.

Cronograma: os campos padrão são **Data de início** e **Data fim**; **Data de entrega** (todos os tipos de card) é preenchida automaticamente ao fechar o card e pode ser editada. Isso vale para a versão `quadros-js` e para a demo.

A demo e o `quadros-js` têm a página **Capacity** (carga por pessoa e por board, por semana ou mês; dias úteis × 8 h a partir das datas do card). Detalhes em `quadros-js/README.md`.

Os boards têm a visão **Cronograma** (tabela com datas editáveis, duração, situação e progresso) ao lado do Gantt, na demo e no `quadros-js`.

### Dados iniciais da demo (Delivery SAP)

A base inicial da demo vem dos cronogramas em `dados-cronogramas/*.xlsx` (um arquivo por projeto). Para atualizar a demo depois de incluir ou alterar um cronograma:

```bash
pip install openpyxl   # uma vez
python3 scripts/cronogramas-para-demo.py
```

O script regrava os dados dentro de `docs/index.html`. Mapeamento: projeto → **Epic**; fase (linha "Resumo") → **Feature**; cada Tarefa ou Marco → **User Story**; tarefas soltas no nível das fases → Feature **Encerramento**. O status vem do % de avanço informado (100% Concluído, acima de 0% Em andamento, 0% A fazer) e a **Data de entrega** dos concluídos recebe o término planejado. Responsáveis viram usuários, sem o sufixo da empresa, por exemplo `(SWO)`. O repositório precisa continuar **privado**, porque esses arquivos têm dados reais de projetos.

O nível **Initiative** (acima do Epic) existe no `quadros-js` e na demo; a versão Next.js/PostgreSQL da raiz continua com a hierarquia anterior (Epic → Feature → User Story → Task/Bug).

## Carregar cronogramas na demo
Coloque o `.xlsx` em `dados-cronogramas/` e rode `python3 scripts/cronogramas-para-demo.py`. O script entende o formato dos cronogramas antigos e o "Modelo para importar" (Nível 1 = Feature, Nível 2 = User Story, Nível 3 = Task; o título da planilha vira o Epic). Quem já tem a demo salva no navegador recebe só os projetos novos, sem perder o que editou.

## Linhas de base, exportação e reimportação (atualizar cronogramas pelo Excel)
- **Linha de base** = fotografia das datas planejadas (início e fim) de todos os cards de um board. A **primeira** (original) é criada sozinha com o primeiro cronograma que entra no board e não pode ser excluída. Novas versões são salvas por **＋ Salvar linha de base** (Cronograma e Gantt) ou marcando "Salvar como nova linha de base" ao reimportar.
- **Comparação:** no Cronograma, as colunas *Início base*, *Fim base* e *Desvio* (fim atual − fim da base; vermelho = atrasou, verde = adiantou). No Gantt, uma barra cinza fina sob cada barra mostra o planejado. Escolha qual versão comparar no seletor "Linha de base".
- **Exportar:** botão "⇩ Exportar Excel" (Cronograma/Gantt, respeita o filtro de Initiative/Epic) ou, em **Administração → Atualizar cronograma**, escolha o board inteiro ou um Epic. A planilha traz a coluna **Código** (ex.: SAP-12), as colunas da importação e as datas da primeira base.
- **Reimportar:** envie a planilha alterada em **Administração → Atualizar cronograma** (a página Importar cards só cria cards novos). Linhas **com Código** atualizam o card (título, pai, status, responsáveis, descrição e campos, incluindo datas); linhas **sem Código** criam cards novos; célula vazia mantém o valor atual. A tela mostra o que vai mudar (antes → depois) antes de gravar, e nada é gravado se houver erro.
