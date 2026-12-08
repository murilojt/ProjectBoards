// Teste de ponta a ponta no navegador (opcional: requer o pacote "playwright" instalado).
// Uso:  1) inicie o servidor com um banco vazio:  PORT=3200 DB_FILE=/tmp/e2e.db npm start
//       2) rode:  BASE=http://localhost:3200 CHROMIUM_PATH=/caminho/do/chromium node tests/e2e-navegador.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE ?? "http://localhost:3200";
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errosJs = [];
  page.on("pageerror", (e) => errosJs.push(String(e)));

  await page.goto(BASE + "/");
  assert.match(page.url(), /entrar\.html$/, "sem sessão deve ir ao login");
  await page.fill("#email", "admin@exemplo.com"); await page.fill("#senha", "errada"); await page.click("button.p");
  await page.waitForSelector("#erro:not([hidden])");
  assert.equal(await page.textContent("#erro"), "E-mail ou senha incorretos.");
  await page.fill("#senha", "troque-esta-senha"); await page.click("button.p");
  await page.waitForURL(BASE + "/");
  await page.waitForSelector("text=Nenhum board ainda");

  await page.click("text=＋ Novo board >> nth=0");
  await page.fill("#nb-n", "Projetos SAP"); await page.fill("#nb-p", "sap"); await page.click("text=Criar board");
  await page.waitForSelector(".top >> text=Projetos SAP");

  const api = async (m, u, b) => (await ctx.request.fetch(BASE + u, { method: m, headers: { "Content-Type": "application/json" }, data: b })).json();
  const est = (await api("GET", "/api/estado")).estado;
  const bd = est.boards[0], c0 = bd.colunas[0].id;
  const dia = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const ep = (await api("POST", "/api/cards", { boardId: bd.id, tipo: "EPIC", titulo: "Migração S/4", col: c0, campos: {} })).id;
  const ft = (await api("POST", "/api/cards", { boardId: bd.id, tipo: "FEATURE", titulo: "Dados mestres", parent: ep, col: c0, campos: {} })).id;
  const st = (await api("POST", "/api/cards", { boardId: bd.id, tipo: "USER_STORY", titulo: "Carga de materiais", parent: ft, col: c0, campos: { f_ini: dia(-15), f_ent: dia(-5) } })).id;
  await api("POST", "/api/cards", { boardId: bd.id, tipo: "TASK", titulo: "Mapear campos", parent: st, col: c0, campos: { f_ini: dia(-15), f_ent: dia(-9) } });
  await page.reload(); await page.waitForSelector("text=Carga de materiais");

  // arrastar e soltar entre colunas persiste no servidor
  await page.locator("[data-card]", { hasText: "Carga de materiais" }).first().dragTo(page.locator("[data-col]").nth(1));
  await page.waitForTimeout(600);
  const depois = (await api("GET", "/api/estado")).estado;
  assert.equal(depois.items.find((i) => i.id === st).col, bd.colunas[1].id);

  // Gantt: story atrasada em destaque e arrasto da barra grava as datas
  await page.click('[data-a="visao"][data-id="gantt"]');
  await page.click('[data-a="gmodo"][data-id="projeto"]'); await page.waitForSelector(".gbar");
  assert.equal(await page.locator(".gbar.late").count(), 2);
  const bx = await page.locator(".gbar.mv").first().boundingBox();
  await page.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await page.mouse.down();
  await page.mouse.move(bx.x + bx.width / 2 + 80, bx.y + bx.height / 2, { steps: 6 }); await page.mouse.up();
  await page.waitForSelector("text=Datas atualizadas.");
  const dep2 = (await api("GET", "/api/estado")).estado.items.find((i) => i.id === st);
  assert.notEqual(dep2.campos.f_ent, dia(-5));

  // administração de usuários
  await page.click('[data-a="usuarios"]');
  await page.fill("#nu-n", "Leitora"); await page.fill("#nu-e", "l@x.com"); await page.fill("#nu-s", "12345678"); await page.selectOption("#nu-p", "LEITOR");
  await page.click("text=Criar usuário"); await page.waitForSelector('td:has-text("l@x.com")');

  assert.deepEqual(errosJs, [], "sem erros de JavaScript");
  await browser.close();
  console.log("e2e do navegador: OK");
})().catch((e) => { console.error("FALHA:", e.message); process.exit(1); });
