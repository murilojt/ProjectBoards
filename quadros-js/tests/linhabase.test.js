import { test, before } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco, semear } from "../server/db.js";
import * as sv from "../server/servico.js";
import { exportar, importar } from "../server/importar.js";
import { criarXlsx, lerPlanilha } from "../server/xlsx.js";

let db, admin, leitor, board;
const planilha = (linhas) => criarXlsx([{ nome: "Cards", linhas }]);
const estado = () => sv.estado(db, admin);
const porTitulo = (t) => estado().items.find((i) => i.titulo === t);

before(() => {
  db = abrirBanco(":memory:");
  semear(db, { email: "a@t.com", senha: "12345678", nome: "Ana Admin" });
  admin = db.prepare("SELECT * FROM usuarios WHERE papel='ADMIN'").get();
  sv.criarUsuario(db, admin, { nome: "Rafael Souza", email: "rafa@t.com", senha: "12345678", papel: "MEMBRO" });
  sv.criarUsuario(db, admin, { nome: "Lia Leitora", email: "lia@t.com", senha: "12345678", papel: "LEITOR" });
  leitor = db.prepare("SELECT * FROM usuarios WHERE email='lia@t.com'").get();
  board = sv.obterBoard(db, sv.criarBoard(db, admin, { nome: "Delivery", prefixo: "SAP" }));
});

test("a primeira carga do board vira a linha de base original; depois só nova versão se pedida", () => {
  assert.equal(estado().linhasBase.length, 0);
  const cab = ["Tipo", "Título", "ID", "Pai (ID)", "Status", "Responsáveis", "Data de início", "Data fim"];
  const r = importar(db, admin, board.id, planilha([cab,
    ["Epic", "Projeto X", 1, "", "A fazer", "Rafael Souza", "01/12/2026", "31/12/2026"],
    ["Feature", "Fase 1", 2, 1, "A fazer", "", "01/12/2026", "15/12/2026"],
    ["User Story", "Entrega A", 3, 2, "A fazer", "Rafael Souza", "01/12/2026", "10/12/2026"],
  ]));
  assert.equal(r.ok, true, JSON.stringify(r.erros));
  assert.equal(r.novaBase, "Linha de base 1 (original)");
  const lb = estado().linhasBase;
  assert.equal(lb.length, 1);
  assert.equal(lb[0].nome, "Linha de base 1 (original)");
  const us = porTitulo("Entrega A");
  assert.deepEqual(lb[0].dados[us.id], ["2026-12-01", "2026-12-10"]);
});

test("exporta com Código/ID/Pai (ID), datas dd/mm/aaaa, base e linhas em branco para novos cards", () => {
  const linhas = lerPlanilha(exportar(db, admin, board.id));
  const cab = linhas[0].c.map((c) => c.v);
  assert.deepEqual(cab.slice(0, 8), ["Código", "ID", "Tipo *", "Título *", "Pai (ID)", "Status", "Responsáveis", "Descrição"]);
  assert.ok(cab.includes("Data fim") && cab.includes("Início base") && cab.includes("Fim base"));
  const col = (n) => cab.indexOf(n);
  const us = linhas.find((l) => l.c[col("Título *")]?.v === "Entrega A");
  assert.match(us.c[0].v, /^SAP-\d+$/);
  assert.equal(us.c[col("Pai (ID)")].v, "2");
  assert.equal(us.c[col("Data fim")].v, "10/12/2026");
  assert.equal(us.c[col("Fim base")].v, "10/12/2026");
  assert.equal(linhas.length, 1 + 3 + 60, "3 cards + 60 linhas em branco numeradas");
  // exportar só um Epic traz o epic e os descendentes
  const e = porTitulo("Projeto X");
  const so = lerPlanilha(exportar(db, admin, board.id, { epic: porTitulo("Fase 1").id }));
  assert.equal(so.length, 1 + 2 + 60);
  assert.ok(e);
});

test("reimportar a planilha exportada, sem mexer, não altera nada", () => {
  const arq = exportar(db, admin, board.id);
  const r = importar(db, admin, board.id, arq);
  assert.equal(r.ok, true, JSON.stringify(r.erros));
  assert.equal(r.atualizados.length, 0);
  assert.equal(r.semMudanca, 3);
  assert.equal(r.linhas.length, 0);
});

test("alterar datas/status/responsável na planilha atualiza os cards pelo código e preserva a linha de base", () => {
  const linhas = lerPlanilha(exportar(db, admin, board.id)).filter((l) => l.c[0]?.v);
  const cab = linhas[0].c.map((c) => c.v), col = (n) => cab.indexOf(n);
  const dados = linhas.map((l) => cab.map((_, i) => l.c[i]?.v ?? ""));
  const us = dados.find((l) => l[col("Título *")] === "Entrega A");
  us[col("Data fim")] = "20/12/2026";
  us[col("Status")] = "Concluído";
  us[col("Responsáveis")] = "Rafael Souza; Ana Admin";
  const arq = planilha(dados);
  const sim = importar(db, admin, board.id, arq, { simular: true });
  assert.equal(sim.ok, true, JSON.stringify(sim.erros));
  assert.equal(sim.atualizados.length, 1);
  const camposMud = sim.atualizados[0].mudancas.map((m) => m.campo).sort();
  assert.deepEqual(camposMud, ["Data fim", "Responsáveis", "Status"]);
  assert.equal(porTitulo("Entrega A").campos.f_ent, "2026-12-10", "simulação não grava");
  const r = importar(db, admin, board.id, arq);
  assert.equal(r.ok, true);
  const novo = porTitulo("Entrega A");
  assert.equal(novo.campos.f_ent, "2026-12-20");
  assert.ok(novo.campos.f_conc, "entrou em Concluído: Data de entrega automática");
  assert.equal(novo.resp.length, 2);
  assert.equal(estado().linhasBase.length, 1, "sem pedir, não cria nova base");
  assert.equal(estado().linhasBase[0].dados[novo.id][1], "2026-12-10", "a base original continua com a data planejada");
});

test("linhas sem Código criam cards novos; com Código inexistente ou tipo trocado dão erro e nada é gravado", () => {
  const cab = ["Código", "ID", "Tipo", "Título", "Pai (ID)", "Data fim"];
  const antes = db.prepare("SELECT COUNT(*) n FROM itens").get().n;
  const us = porTitulo("Entrega A");
  const cod = `SAP-${us.num}`;
  const ok = importar(db, admin, board.id, planilha([cab, ["", 1, "Task", "Subtarefa nova", cod, "12/12/2026"]]));
  assert.equal(ok.ok, true, JSON.stringify(ok.erros));
  assert.equal(ok.linhas.length, 1);
  assert.equal(porTitulo("Subtarefa nova").parent, us.id);
  const ruim = importar(db, admin, board.id, planilha([cab, ["SAP-999", 1, "Task", "x", "", ""], [cod, 2, "Epic", "", "", ""], [cod, 3, "", "", "", ""]]));
  assert.equal(ruim.ok, false);
  const msg = ruim.erros.map((e) => e.mensagem).join(" | ");
  assert.match(msg, /SAP-999.*não existe/);
  assert.match(msg, /não pode ser alterado/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM itens").get().n, antes + 1);
});

test("replanejar com 'nova linha de base' guarda mais uma versão sem apagar a original", () => {
  const linhas = lerPlanilha(exportar(db, admin, board.id)).filter((l) => l.c[0]?.v);
  const cab = linhas[0].c.map((c) => c.v), col = (n) => cab.indexOf(n);
  const dados = linhas.map((l) => cab.map((_, i) => l.c[i]?.v ?? ""));
  dados.find((l) => l[col("Título *")] === "Fase 1")[col("Data fim")] = "30/12/2026";
  const r = importar(db, admin, board.id, planilha(dados), { novaBase: "Replanejamento dezembro" });
  assert.equal(r.ok, true, JSON.stringify(r.erros));
  assert.equal(r.novaBase, "Replanejamento dezembro");
  const lb = estado().linhasBase;
  assert.equal(lb.length, 2);
  const fase = porTitulo("Fase 1");
  assert.equal(lb[0].dados[fase.id][1], "2026-12-15", "original preservada");
  assert.equal(lb[1].dados[fase.id][1], "2026-12-30", "nova versão com as datas replanejadas");
  assert.equal(lb[1].nome, "Replanejamento dezembro");
});

test("salvar e excluir linhas de base: permissões e proteção da original", () => {
  assert.throws(() => sv.criarLinhaBase(db, leitor, board.id, "x"), /Leitor/);
  const { id } = sv.criarLinhaBase(db, admin, board.id, "  Versão manual  ");
  assert.equal(estado().linhasBase.at(-1).nome, "Versão manual");
  sv.criarLinhaBase(db, admin, board.id, "");
  assert.match(estado().linhasBase.at(-1).nome, /^Linha de base 4$/);
  assert.throws(() => sv.excluirLinhaBase(db, admin, estado().linhasBase[0].id), /original/);
  sv.excluirLinhaBase(db, admin, id);
  assert.equal(estado().linhasBase.some((l) => l.id === id), false);
  const membro = db.prepare("SELECT * FROM usuarios WHERE email='rafa@t.com'").get();
  assert.throws(() => sv.excluirLinhaBase(db, membro, estado().linhasBase[1].id), /administradores/);
});

test("bancos já existentes ganham a linha de base original ao subir (migração)", () => {
  const db2 = abrirBanco(":memory:");
  semear(db2, { email: "b@t.com", senha: "12345678" });
  const adm2 = db2.prepare("SELECT * FROM usuarios WHERE papel='ADMIN'").get();
  const b2 = sv.obterBoard(db2, sv.criarBoard(db2, adm2, { nome: "Velho", prefixo: "OLD" }));
  const col = db2.prepare("SELECT id FROM colunas WHERE board_id=? ORDER BY ordem").get(b2.id).id;
  sv.criarCard(db2, adm2, { boardId: b2.id, tipo: "EPIC", titulo: "Antigo", col, campos: { f_ini: "2026-01-05", f_ent: "2026-02-05" } });
  assert.equal(sv.estado(db2, adm2).linhasBase.length, 0);
  semear(db2, { email: "b@t.com", senha: "12345678" });
  const lb = sv.estado(db2, adm2).linhasBase;
  assert.equal(lb.length, 1);
  assert.equal(Object.values(lb[0].dados)[0][1], "2026-02-05");
  semear(db2, { email: "b@t.com", senha: "12345678" });
  assert.equal(sv.estado(db2, adm2).linhasBase.length, 1, "idempotente");
});
