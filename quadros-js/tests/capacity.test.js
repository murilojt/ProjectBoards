import test from "node:test";
import assert from "node:assert/strict";
import "../public/capacity.js";
const Cap = globalThis.Cap;

const boards = [
  { id: "b1", nome: "SAP", colunas: [{ id: "c1", cat: "PENDENTE" }, { id: "c3", cat: "CONCLUIDO" }] },
  { id: "b2", nome: "Portal", colunas: [{ id: "d1", cat: "EM_PROGRESSO" }] },
];
const users = [{ id: "u1", nome: "Ana" }, { id: "u2", nome: "Bruno" }];
const card = (id, o) => ({ id, boardId: "b1", col: "c1", parent: null, resp: ["u1"], campos: {}, ...o });
const dados = (items) => ({ users, boards, items });
const base = { modo: "semana", ref: "2026-12-08", n: 4, hoje: "2026-12-09" };

test("períodos: semana começa na segunda, 40 h; mês usa os dias úteis", () => {
  const s = Cap.periodos("semana", "2026-12-09", 3);
  assert.equal(s[0].ini, "2026-12-07"); assert.equal(s[0].fim, "2026-12-13");
  assert.deepEqual(s.map((p) => p.cap), [40, 40, 40]);
  const m = Cap.periodos("mes", "2026-12-09", 2);
  assert.equal(m[0].ini, "2026-12-01"); assert.equal(m[0].fim, "2026-12-31"); assert.equal(m[0].cap, 23 * 8);
  assert.equal(m[1].ini, "2027-01-01");
});

test("card de segunda a sexta = 40 h; fim de semana não conta; cruza semanas dia a dia", () => {
  const r = Cap.calcular(dados([
    card("t1", { campos: { f_ini: "2026-12-07", f_ent: "2026-12-11" } }),
    card("t2", { resp: ["u2"], campos: { f_ini: "2026-12-10", f_ent: "2026-12-15" } }), // qui,sex | seg,ter
  ]), base);
  const ana = r.linhas.find((l) => l.user.id === "u1"), bru = r.linhas.find((l) => l.user.id === "u2");
  assert.equal(ana.celulas[0].h, 40);
  assert.equal(bru.celulas[0].h, 16); assert.equal(bru.celulas[1].h, 16);
});

test("cards no mesmo dia somam (sobrecarga) e a carga é dividida por board", () => {
  const r = Cap.calcular(dados([
    card("a", { campos: { f_ini: "2026-12-07", f_ent: "2026-12-11" } }),
    card("b", { boardId: "b2", col: "d1", campos: { f_ini: "2026-12-07", f_ent: "2026-12-08" } }),
  ]), base);
  const c = r.linhas[0].celulas[0];
  assert.equal(c.h, 56); assert.deepEqual(c.porBoard, { b1: 40, b2: 16 });
  assert.equal(r.resumo.sobre, 1); assert.equal(r.resumo.carga, 56); assert.equal(r.resumo.capacity, 80);
});

test("vários responsáveis: cada um recebe a carga inteira", () => {
  const r = Cap.calcular(dados([card("a", { resp: ["u1", "u2"], campos: { f_ini: "2026-12-07", f_ent: "2026-12-07" } })]), base);
  assert.deepEqual(r.linhas.map((l) => l.celulas[0].h), [8, 8]);
});

test("só o nível mais baixo conta: card com filhos é ignorado", () => {
  const r = Cap.calcular(dados([
    card("pai", { campos: { f_ini: "2026-12-07", f_ent: "2026-12-11" } }),
    card("f1", { parent: "pai", campos: { f_ini: "2026-12-07", f_ent: "2026-12-08" } }),
  ]), base);
  assert.equal(r.linhas[0].celulas[0].h, 16);
});

test("concluídos ficam de fora, a menos que se peça; boards filtrados", () => {
  const it = [card("a", { col: "c3", campos: { f_ini: "2026-12-07", f_ent: "2026-12-07" } })];
  assert.equal(Cap.calcular(dados(it), base).linhas[0].celulas[0].h, 0);
  assert.equal(Cap.calcular(dados(it), { ...base, concluidos: true }).linhas[0].celulas[0].h, 8);
  assert.equal(Cap.calcular(dados(it), { ...base, concluidos: true, boards: ["b2"] }).linhas[0].celulas[0].h, 0);
});

test("sem datas, sem responsável ou datas invertidas ficam fora da conta, com o motivo", () => {
  const r = Cap.calcular(dados([
    card("a", { campos: {} }),
    card("b", { resp: [], campos: { f_ini: "2026-12-07", f_ent: "2026-12-08" } }),
    card("c", { campos: { f_ini: "2026-12-10", f_ent: "2026-12-08" } }),
    card("d", { resp: [], campos: {} }),
  ]), base);
  assert.deepEqual(r.fora.map((f) => [f.item.id, f.motivo]), [
    ["a", "sem datas"], ["b", "sem responsável"], ["c", "data de início depois da data fim"], ["d", "sem responsável e sem datas"],
  ]);
  assert.equal(r.resumo.fora, 4); assert.equal(r.resumo.carga, 0);
});

test("visão mensal soma os dias úteis do mês", () => {
  const r = Cap.calcular(dados([card("a", { campos: { f_ini: "2026-12-28", f_ent: "2027-01-05" } })]), { modo: "mes", ref: "2026-12-01", n: 2, hoje: "2026-12-09" });
  assert.equal(r.linhas[0].celulas[0].h, 4 * 8); // 28,29,30,31
  assert.equal(r.linhas[0].celulas[1].h, 3 * 8); // 1(sex),4(seg),5(ter) — 2 e 3 são fim de semana
});
