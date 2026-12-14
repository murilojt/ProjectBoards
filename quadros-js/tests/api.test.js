import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco, semear } from "../server/db.js";
import { criarServidor } from "../server/index.js";

let srv, base, db;
before(async () => {
  db = abrirBanco(":memory:");
  semear(db, { email: "admin@t.com", senha: "senha-admin-1" });
  srv = criarServidor(db);
  await new Promise((r) => srv.listen(0, r));
  base = `http://localhost:${srv.address().port}`;
});
after(() => srv.close());

class Cliente {
  cookie = "";
  async req(metodo, caminho, corpo) {
    const r = await fetch(base + caminho, { method: metodo, redirect: "manual", headers: { "Content-Type": "application/json", ...(this.cookie && { Cookie: this.cookie }) }, body: corpo ? JSON.stringify(corpo) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) this.cookie = sc.split(";")[0];
    return { status: r.status, json: await r.json().catch(() => ({})) };
  }
  async entrar(email, senha) { return this.req("POST", "/api/entrar", { email, senha }); }
}
const admin = async () => { const c = new Cliente(); assert.equal((await c.entrar("admin@t.com", "senha-admin-1")).status, 200); return c; };

test("exige autenticação e recusa senha errada", async () => {
  assert.equal((await new Cliente().req("GET", "/api/estado")).status, 401);
  assert.equal((await new Cliente().entrar("admin@t.com", "errada")).status, 401);
  const r = await fetch(base + "/", { redirect: "manual" });
  assert.equal(r.status, 302);
});

test("estado inicial: sem cards de exemplo, só admin e campos padrão", async () => {
  const c = await admin();
  const { json } = await c.req("GET", "/api/estado");
  assert.equal(json.estado.items.length, 0);
  assert.equal(json.estado.boards.length, 0);
  assert.deepEqual(json.estado.campos.map((x) => x.id).sort(), ["f_conc", "f_ent", "f_ini", "f_prio", "f_pts"]);
  assert.equal(json.estado.eu.papel, "ADMIN");
});

test("fluxo completo: board, hierarquia, mover, campos, comentário, exclusão", async () => {
  const c = await admin();
  let r = await c.req("POST", "/api/boards", { nome: "Teste", prefixo: "tst" });
  assert.equal(r.status, 200);
  let b = r.json.estado.boards.find((x) => x.prefixo === "TST");
  assert.equal(b.colunas.length, 5);
  assert.equal((await c.req("POST", "/api/boards", { nome: "Outro", prefixo: "TST" })).json.erro, "Esse prefixo já está em uso.");
  const [aFazer, , , , feito] = b.colunas;

  const epic = (await c.req("POST", "/api/cards", { boardId: b.id, tipo: "EPIC", titulo: "Epic 1", col: aFazer.id, resp: [], campos: {} })).json.id;
  const feat = (await c.req("POST", "/api/cards", { boardId: b.id, tipo: "FEATURE", titulo: "Feat", parent: epic, col: aFazer.id, campos: { f_ini: "2026-12-01", f_ent: "2026-12-20" } })).json.id;
  // hierarquia inválida: Task direto no Epic
  r = await c.req("POST", "/api/cards", { boardId: b.id, tipo: "TASK", titulo: "x", parent: epic, col: aFazer.id });
  assert.equal(r.status, 400); assert.match(r.json.erro, /Task não pode ter Epic como pai/);
  const hist = (await c.req("POST", "/api/cards", { boardId: b.id, tipo: "USER_STORY", titulo: "Story", parent: feat, col: aFazer.id })).json.id;
  const task = (await c.req("POST", "/api/cards", { boardId: b.id, tipo: "TASK", titulo: "Task", parent: hist, col: aFazer.id })).json.id;
  r = await c.req("GET", "/api/estado");
  const it = r.json.estado.items.find((x) => x.id === feat);
  assert.equal(it.campos.f_ent, "2026-12-20");
  assert.equal(r.json.estado.items.find((x) => x.id === epic).num, 1);
  assert.equal(r.json.estado.items.find((x) => x.id === task).num, 4);

  // datas inválidas e campo de outro tipo
  assert.equal((await c.req("PATCH", `/api/cards/${feat}`, { campos: { f_ent: "31/12/2026" } })).status, 400);
  assert.equal((await c.req("PATCH", `/api/cards/${epic}`, { campos: { f_pts: 3 } })).status, 400);
  // atualiza datas, título e responsável
  r = await c.req("PATCH", `/api/cards/${task}`, { titulo: "Task renomeada", campos: { f_ini: "2026-12-02", f_ent: "2026-12-05" }, resp: [r.json.estado.eu.id] });
  assert.equal(r.status, 200);
  const t2 = r.json.estado.items.find((x) => x.id === task);
  assert.equal(t2.titulo, "Task renomeada"); assert.equal(t2.resp.length, 1);
  assert.ok(t2.hist.some((h) => h.a === "alterou o título"));

  // mover registra histórico e muda a ordem
  r = await c.req("POST", `/api/cards/${task}/mover`, { col: feito.id, antesDe: epic });
  const it2 = r.json.estado.items;
  assert.equal(it2[0].id, task);
  assert.equal(it2.find((x) => x.id === task).col, feito.id);
  assert.match(it2.find((x) => x.id === task).hist[0].a, /A fazer → Concluído/);

  // comentário
  r = await c.req("POST", `/api/cards/${task}/comentarios`, { texto: "ok" });
  assert.equal(r.json.estado.items.find((x) => x.id === task).coms.length, 1);
  assert.equal((await c.req("POST", `/api/cards/${task}/comentarios`, { texto: "  " })).status, 400);

  // exclusão desvinculando filhos
  r = await c.req("DELETE", `/api/cards/${hist}?modo=desv`);
  assert.equal(r.json.estado.items.find((x) => x.id === task).parent, null);
  // exclusão com filhos
  r = await c.req("DELETE", `/api/cards/${epic}?modo=filhos`);
  assert.equal(r.json.estado.items.some((x) => x.id === epic || x.id === feat), false);
});

test("campos: obrigatório, soft delete, só admin; fórmula não é gravada", async () => {
  const c = await admin();
  const b = (await c.req("GET", "/api/estado")).json.estado.boards.find((x) => x.prefixo === "TST");
  let r = await c.req("POST", "/api/campos", { nome: "Ambiente", tipo: "LISTA", opcoes: ["DEV", "PRD"], tipos: ["BUG"], obrig: true });
  assert.equal(r.status, 200);
  const amb = r.json.estado.campos.find((x) => x.nome === "Ambiente");
  assert.equal(amb.tipos.BUG.obrig, true);
  r = await c.req("POST", "/api/cards", { boardId: b.id, tipo: "BUG", titulo: "Bug", col: b.colunas[0].id });
  assert.equal(r.status, 400); assert.match(r.json.erro, /campo obrigatório: Ambiente/);
  r = await c.req("POST", "/api/cards", { boardId: b.id, tipo: "BUG", titulo: "Bug", col: b.colunas[0].id, campos: { [amb.id]: "XYZ" } });
  assert.equal(r.status, 400);
  r = await c.req("POST", "/api/cards", { boardId: b.id, tipo: "BUG", titulo: "Bug", col: b.colunas[0].id, campos: { [amb.id]: "DEV" } });
  assert.equal(r.status, 200);
  // limpar obrigatório é recusado
  assert.equal((await c.req("PATCH", `/api/cards/${r.json.id}`, { campos: { [amb.id]: null } })).status, 400);
  // campo padrão não pode ser excluído
  assert.equal((await c.req("DELETE", "/api/campos/f_prio")).status, 400);
  // exclusão lógica: some do estado, valor permanece no banco
  r = await c.req("DELETE", `/api/campos/${amb.id}`);
  assert.equal(r.json.estado.campos.some((x) => x.id === amb.id), false);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM campos WHERE id=? AND excluido_em IS NOT NULL").get(amb.id).n, 1);
});

test("perfis: Membro edita mas não administra; Leitor só lê (validado no servidor)", async () => {
  const a = await admin();
  assert.equal((await a.req("POST", "/api/usuarios", { nome: "Mem", email: "mem@t.com", senha: "12345678", papel: "MEMBRO" })).status, 200);
  assert.equal((await a.req("POST", "/api/usuarios", { nome: "Lei", email: "lei@t.com", senha: "12345678", papel: "LEITOR" })).status, 200);
  assert.equal((await a.req("POST", "/api/usuarios", { nome: "Dup", email: "MEM@t.com", senha: "12345678", papel: "LEITOR" })).status, 400);
  const b = (await a.req("GET", "/api/estado")).json.estado.boards.find((x) => x.prefixo === "TST");

  const m = new Cliente(); await m.entrar("mem@t.com", "12345678");
  assert.equal((await m.req("POST", "/api/cards", { boardId: b.id, tipo: "EPIC", titulo: "Do membro", col: b.colunas[0].id })).status, 200);
  assert.equal((await m.req("POST", "/api/campos", { nome: "Z", tipo: "TEXTO_CURTO", tipos: ["EPIC"] })).status, 403);
  assert.equal((await m.req("POST", "/api/boards", { nome: "N", prefixo: "NNN" })).status, 403);
  assert.equal((await m.req("PATCH", `/api/colunas/${b.colunas[0].id}`, { nome: "x" })).status, 403);
  const est = (await m.req("GET", "/api/estado")).json.estado;
  assert.equal(est.users.every((u) => u.email === undefined), true); // e-mails só para admin

  const l = new Cliente(); await l.entrar("lei@t.com", "12345678");
  const ep = est.items[0];
  for (const [mt, url, corpo] of [
    ["POST", "/api/cards", { boardId: b.id, tipo: "EPIC", titulo: "x", col: b.colunas[0].id }],
    ["PATCH", `/api/cards/${ep.id}`, { titulo: "hack" }],
    ["POST", `/api/cards/${ep.id}/mover`, { col: b.colunas[1].id }],
    ["DELETE", `/api/cards/${ep.id}`, undefined],
    ["POST", `/api/cards/${ep.id}/comentarios`, { texto: "oi" }],
  ]) assert.equal((await l.req(mt, url, corpo)).status, 403, `${mt} ${url}`);
  assert.equal((await l.req("GET", "/api/estado")).status, 200);
  // último admin não pode ser rebaixado
  const adm = est.users.find((u) => u.nome === "Administrador");
  assert.equal((await a.req("PATCH", `/api/usuarios/${adm.id}`, { papel: "MEMBRO" })).status, 400);
});

test("colunas: WIP e categoria validados; visibilidade por board; prefs por usuário", async () => {
  const c = await admin();
  const b = (await c.req("GET", "/api/estado")).json.estado.boards.find((x) => x.prefixo === "TST");
  const col = b.colunas[0].id;
  assert.equal((await c.req("PATCH", `/api/colunas/${col}`, { wip: 0 })).status, 400);
  assert.equal((await c.req("PATCH", `/api/colunas/${col}`, { cat: "XPTO" })).status, 400);
  let r = await c.req("PATCH", `/api/colunas/${col}`, { nome: "Backlog", wip: 3, cat: "PENDENTE" });
  assert.equal(r.json.estado.boards.find((x) => x.id === b.id).colunas[0].wip, 3);
  r = await c.req("POST", `/api/boards/${b.id}/colunas`);
  assert.equal(r.json.estado.boards.find((x) => x.id === b.id).colunas.length, 6);
  r = await c.req("PATCH", `/api/boards/${b.id}/visibilidade`, { campoId: "f_prio", form: false });
  assert.equal(r.json.estado.boards.find((x) => x.id === b.id).vis.f_prio.form, false);
  r = await c.req("PUT", "/api/prefs", { visao: "gantt", nivel: "FEATURE" });
  assert.equal(r.json.estado.prefs.visao, "gantt");
});

test("exige Content-Type JSON em escritas (proteção CSRF) e bloqueia path traversal", async () => {
  const c = await admin();
  const r = await fetch(base + "/api/cards", { method: "POST", headers: { Cookie: c.cookie, "Content-Type": "text/plain" }, body: "{}" });
  assert.equal(r.status, 415);
  const t = await fetch(base + "/..%2f..%2fpackage.json");
  assert.ok([403, 404].includes(t.status));
  const h = await fetch(base + "/entrar.html");
  assert.equal(h.headers.get("x-content-type-options"), "nosniff");
});

test("modo sem login: abre direto como administrador", async () => {
  const db2 = abrirBanco(":memory:");
  semear(db2, { email: "a@t.com", senha: "12345678" });
  const s2 = criarServidor(db2, { semLogin: true });
  await new Promise((r) => s2.listen(0, r));
  const b2 = `http://localhost:${s2.address().port}`;
  const r = await fetch(b2 + "/api/estado");
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.estado.eu.papel, "ADMIN");
  assert.equal(j.estado.eu.semLogin, true);
  assert.equal((await fetch(b2 + "/", { redirect: "manual" })).status, 200);
  assert.equal((await fetch(b2 + "/entrar.html", { redirect: "manual" })).status, 302);
  s2.close();
});

test("Data de entrega (automática): preenchida ao fechar, limpa ao reabrir; vale para todos os tipos", async () => {
  const c = await admin();
  const hoje = new Date().toLocaleDateString("sv-SE");
  const est = (await c.req("GET", "/api/estado")).json.estado;
  const conc = est.campos.find((x) => x.id === "f_conc");
  assert.ok(conc && conc.sistema && conc.tipo === "DATA");
  assert.deepEqual(Object.keys(conc.tipos).sort(), ["BUG", "EPIC", "FEATURE", "INITIATIVE", "TASK", "USER_STORY"]);
  const b = est.boards.find((x) => x.prefixo === "TST");
  const [aFazer, , , , feito] = b.colunas;
  const ep = (await c.req("POST", "/api/cards", { boardId: b.id, tipo: "EPIC", titulo: "Epic conc", col: aFazer.id })).json.id;
  const ft = (await c.req("POST", "/api/cards", { boardId: b.id, tipo: "FEATURE", titulo: "Feat conc", parent: ep, col: aFazer.id })).json.id;
  const st = (await c.req("POST", "/api/cards", { boardId: b.id, tipo: "USER_STORY", titulo: "Story conc", parent: ft, col: aFazer.id })).json.id;
  const tk = (await c.req("POST", "/api/cards", { boardId: b.id, tipo: "TASK", titulo: "Task conc", parent: st, col: aFazer.id, campos: { f_ini: "2026-12-01", f_ent: "2026-12-10" } })).json.id;
  const item = (e, id) => { assert.ok(e.estado, JSON.stringify(e)); return e.estado.items.find((i) => i.id === id); };
  // fechar: preenche com a data de hoje e preserva as demais datas
  let r = await c.req("POST", `/api/cards/${tk}/mover`, { col: feito.id });
  assert.equal(item(r.json, tk).campos.f_conc, hoje);
  assert.equal(item(r.json, tk).campos.f_ent, "2026-12-10");
  // reabrir: limpa
  r = await c.req("POST", `/api/cards/${tk}/mover`, { col: aFazer.id });
  assert.equal(item(r.json, tk).campos.f_conc, undefined);
  // fechar a story também
  r = await c.req("POST", `/api/cards/${st}/mover`, { col: feito.id });
  assert.equal(item(r.json, st).campos.f_conc, hoje);
  // correção manual da data é permitida e não é sobrescrita ao mover dentro de colunas concluídas
  r = await c.req("PATCH", `/api/cards/${st}`, { campos: { f_conc: "2026-11-30" } });
  assert.equal(item(r.json, st).campos.f_conc, "2026-11-30");
  // Epic e Feature também têm o campo
  r = await c.req("POST", `/api/cards/${ep}/mover`, { col: feito.id });
  assert.equal(item(r.json, ep).campos.f_conc, hoje);
  // criar já em coluna Concluído também preenche
  r = await c.req("POST", "/api/cards", { boardId: b.id, tipo: "TASK", titulo: "Task nasce concluída", parent: st, col: feito.id });
  assert.equal(item((await c.req("GET", "/api/estado")).json, r.json.id).campos.f_conc, hoje);
});

test("Initiative fica acima do Epic: Initiative › Epic › Feature › User Story › Task/Bug", async () => {
  const c = await admin();
  const est = (await c.req("GET", "/api/estado")).json.estado;
  const b = est.boards.find((x) => x.prefixo === "TST");
  const col = b.colunas[0].id;
  const novo = (tipo, titulo, parent) => c.req("POST", "/api/cards", { boardId: b.id, tipo, titulo, parent, col });
  const ini = await novo("INITIATIVE", "Transformação Digital");
  assert.equal(ini.status, 200, JSON.stringify(ini.json));
  const ep = await novo("EPIC", "Epic da initiative", ini.json.id);
  assert.equal(ep.status, 200, JSON.stringify(ep.json));
  const ft = await novo("FEATURE", "Feature do epic", ep.json.id);
  assert.equal(ft.status, 200);
  // regras: Initiative não tem pai; Epic só aceita Initiative; Feature não pode ficar direto sob Initiative
  assert.equal((await novo("INITIATIVE", "Initiative com pai", ep.json.id)).status, 400);
  assert.equal((await novo("EPIC", "Epic sob feature", ft.json.id)).status, 400);
  assert.equal((await novo("FEATURE", "Feature direto na initiative", ini.json.id)).status, 400);
  // Epic sem Initiative continua permitido (pai é opcional)
  assert.equal((await novo("EPIC", "Epic solto")).status, 200);
  // campos padrão valem para Initiative
  const campos = (await c.req("GET", "/api/estado")).json.estado.campos;
  for (const id of ["f_prio", "f_ini", "f_ent", "f_conc"]) assert.ok(campos.find((x) => x.id === id).tipos.INITIATIVE?.ativo, id);
  const r = await c.req("PATCH", `/api/cards/${ini.json.id}`, { campos: { f_ini: "2026-12-01", f_ent: "2027-03-31" } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
});
