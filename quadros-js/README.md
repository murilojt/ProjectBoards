# Quadros — versão HTML + JavaScript + Node (banco SQLite)

Mesma ideia do Quadros (boards Kanban, hierarquia Initiative → Epic → Feature → User Story → Task/Bug, campos personalizados, Gantt), reescrita sem frameworks:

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
- **Importação por planilha Excel** (menu "Importar cards"): baixe a planilha modelo (gerada com as colunas dos campos atuais, linhas de exemplo e aba "Instruções"), preencha — cada linha vira um card e cada coluna preenche um campo — e envie o `.xlsx`. A planilha é validada antes (tipo, hierarquia/pai, status, datas, listas, usuários, obrigatórios) e a importação é **tudo ou nada**: havendo erro, a tela mostra a linha e o problema e nada é criado. **Tipo**, **Status** e campos do tipo Lista (ex.: Prioridade) são listas suspensas, alimentadas pela aba `Listas` do próprio arquivo. A coluna **ID** já vem numerada de 1 a 200 (linhas só com o ID são ignoradas); para ligar um card a outro, digite em **Pai (ID)** o número do ID da linha do pai — em qualquer ordem — ou o código de um card que já existe (ex.: `SAP-1`). Erros de referência (ID inexistente, repetido, circular) são apontados por linha. Datas aceitam `dd/mm/aaaa` ou data nativa do Excel; números aceitam vírgula decimal. Limites: 5 MB e 2000 linhas por envio. Leitura/escrita de `.xlsx` feita sem dependências (`server/xlsx.js`).
- Boards com colunas configuráveis (WIP e categoria de status), níveis Epic/Feature/User Story, cards com filhos expansíveis, backlog em árvore, lista, filtros e busca global.
- Detalhe do card: comentários, histórico, campos, responsáveis, exclusão com escolha (excluir filhos ou desvinculá-los).
- Campos personalizados por tipo (matriz), obrigatórios, ocultar por board, exclusão lógica (somente admin), fórmulas.
- **Vínculos pelo card**: em qualquer card dá para definir o **pai** (lista "Pai" logo abaixo do título; a Initiative não tem pai) e, na seção **Itens filhos**, **vincular um item existente** (a lista mostra os do tipo certo, indicando onde estão hoje) ou **desvincular** com o ✕. Só entram tipos permitidos pela hierarquia: a Initiative recebe Epics, o Epic recebe Features e a Initiative como pai, e assim por diante.
- **Initiative** (nível acima do Epic): hierarquia **Initiative › Epic › Feature › User Story › Task/Bug**. Initiative não tem pai; o pai do Epic é a Initiative (opcional, como nos demais níveis). Tem Prioridade e as três datas (calculadas pelos filhos no Gantt e no Cronograma); campos personalizados podem ser ativados para ela em Campos. A importação por Excel aceita `Initiative` (ou `Iniciativa`) na coluna Tipo. Bancos existentes são ajustados sozinhos ao subir o servidor.
- **Cronograma** (aba ao lado do Gantt, em cada board): tabela hierárquica Initiative › Epic › Feature › User Story › Task/Bug com responsável, status, **Início**, **Fim**, duração em dias úteis, **Entrega**, **situação** (em atraso, em andamento, planejado, concluído, sem datas; entregas atrasadas mostram "Entregue com N d de atraso") e progresso. As datas de Task, Bug e User Story são **editáveis direto na tabela** (início depois do fim é recusado); as de Epic e Feature são calculadas dos filhos. Filtros por situação e responsável, expandir/recolher, e clicar no título abre o card. Código em `public/cronograma.js` (o mesmo na demo).
- **Capacity da equipe** (menu "Capacity"): carga de cada pessoa por **semana ou mês**, calculada a partir dos cards em que ela é responsável. Cada card com Data de início e Data fim vale **dias úteis × 8 h** para cada responsável (fins de semana não contam; capacity fixa de 40 h por semana). Só o nível mais baixo da hierarquia é contado (um card com filhos é ignorado). Células verdes (até 80%), amarelas (81–100%) e vermelhas (acima de 100%, com o excesso em horas); a barra mostra a distribuição **por board**, dá para filtrar boards, incluir concluídos, abrir as horas por board e clicar numa célula para ver os cards. Cards sem datas ou sem responsável ficam fora da conta e são listados. A lógica está em `public/capacity.js` (testada em `tests/capacity.test.js`) e é a mesma da demo.
- **Cronograma e entrega (campos padrão do sistema)**: Todos os tipos de card (Initiative, Epic, Feature, User Story, Task e Bug) têm **Data de início**, **Data fim** e **Data de entrega**. Tasks e User Stories têm ainda **Data de entrega**, preenchida automaticamente com a data de hoje quando o card vai para uma coluna de status Concluído (inclusive ao ser criado ou importado já concluído) e limpa se o card for reaberto. Ela continua editável no card, para corrigir a data. As três datas aparecem na face do card no quadro ("Início 01/12", "Fim 15/12", "Entrega 05/12"); cada board pode ocultá-las em Personalizar > Campos visíveis. Em bancos já existentes, rode o servidor para migrar (o campo antigo "Data de entrega" passa a se chamar "Data fim").
- **Gantt**: uma única visão com todos os cards (Initiative › Epic › Feature › User Story › Task/Bug), com um **filtro por Initiative / Epic** no topo que isola um projeto. O mesmo filtro existe nas visões **Board**, **Lista** e **Cronograma**, e a escolha é compartilhada entre elas e o Gantt. Datas de Epic e Feature calculadas, arrastar/redimensionar barras, atrasos em destaque.
- Administração de usuários (somente admin).

## Testes

```bash
npm test                      # testes de API e de importação (node:test), banco em memória
```

Teste de navegador (opcional, precisa do pacote `playwright`): veja o cabeçalho de `tests/e2e-navegador.cjs`.

## Estrutura

```
server/dominio.js   regras puras (hierarquia, permissões, validação de valores)
server/servico.js   casos de uso com permissões, transações e histórico
server/importar.js  planilha modelo e importação de cards a partir do Excel
server/xlsx.js      leitura/escrita de .xlsx (ZIP + XML) sem dependências
server/db.js        esquema SQLite, senhas (scrypt), seed idempotente
server/index.js     servidor HTTP, sessão, rotas /api, arquivos estáticos, cabeçalhos de segurança
public/             index.html, app.js, estilo.css, entrar.html/js
tests/              testes de API e de navegador
```

Cada escrita na API devolve o estado atualizado (`estado`), então a tela nunca fica fora de sincronia com o banco.

## Pendências

Raias (swimlanes), dependências (setas) no Gantt, editor rico de descrição, anexos de arquivos, regras/automações.

## Linhas de base, exportação e reimportação (atualizar cronogramas pelo Excel)
- **Linha de base** = fotografia das datas planejadas (início e fim) de todos os cards de um board. A **primeira** (original) é criada sozinha com o primeiro cronograma que entra no board e não pode ser excluída. Novas versões são salvas por **＋ Salvar linha de base** (Cronograma e Gantt) ou marcando "Salvar como nova linha de base" ao reimportar.
- **Comparação:** no Cronograma, as colunas *Início base*, *Fim base* e *Desvio* (fim atual − fim da base; vermelho = atrasou, verde = adiantou). No Gantt, uma barra cinza fina sob cada barra mostra o planejado. Escolha qual versão comparar no seletor "Linha de base".
- **Exportar:** botão "⇩ Exportar Excel" (Cronograma/Gantt, respeita o filtro de Initiative/Epic) ou, em **Administração → Atualizar cronograma**, escolha o board inteiro ou um Epic. A planilha traz a coluna **Código** (ex.: SAP-12), as colunas da importação e as datas da primeira base.
- **Reimportar:** envie a planilha alterada em **Administração → Atualizar cronograma** (a página Importar cards só cria cards novos). Linhas **com Código** atualizam o card (título, pai, status, responsáveis, descrição e campos, incluindo datas); linhas **sem Código** criam cards novos; célula vazia mantém o valor atual. A tela mostra o que vai mudar (antes → depois) antes de gravar, e nada é gravado se houver erro.
