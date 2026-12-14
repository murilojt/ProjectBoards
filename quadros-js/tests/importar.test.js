import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { abrirBanco, semear } from "../server/db.js";
import { criarServidor } from "../server/index.js";
import * as sv from "../server/servico.js";
import { importar, modelo } from "../server/importar.js";
import { criarXlsx, lerPlanilha } from "../server/xlsx.js";

let db, admin, board, leitor;
const planilha = (linhas) => criarXlsx([{ nome: "Cards", linhas }]);
const contar = () => db.prepare("SELECT COUNT(*) n FROM itens").get().n;

before(() => {
  db = abrirBanco(":memory:");
  semear(db, { email: "a@t.com", senha: "12345678", nome: "Ana Admin" });
  admin = db.prepare("SELECT * FROM usuarios WHERE papel='ADMIN'").get();
  sv.criarUsuario(db, admin, { nome: "Rafael Souza", email: "rafa@t.com", senha: "12345678", papel: "MEMBRO" });
  sv.criarUsuario(db, admin, { nome: "Lia Leitora", email: "lia@t.com", senha: "12345678", papel: "LEITOR" });
  leitor = db.prepare("SELECT * FROM usuarios WHERE email='lia@t.com'").get();
  const id = sv.criarBoard(db, admin, { nome: "SAP", prefixo: "SAP" });
  board = sv.obterBoard(db, id);
  sv.criarCampo(db, admin, { nome: "Ambiente", tipo: "LISTA", opcoes: ["DEV", "QAS", "PRD"], tipos: ["BUG"], obrig: true });
  sv.criarCampo(db, admin, { nome: "Valor", tipo: "MOEDA", tipos: ["USER_STORY"] });
  sv.criarCampo(db, admin, { nome: "Responsável técnico", tipo: "USUARIO", tipos: ["TASK"] });
});

test("xlsx: escreve e lê de volta (acentos, números e texto)", () => {
  const l = lerPlanilha(planilha([["Título", "Qtd"], ["Ação & <teste>", 42]]));
  assert.equal(l[0].c[0].v, "Título");
  assert.equal(l[1].c[0].v, "Ação & <teste>");
  assert.deepEqual(l[1].c[1], { v: "42", num: true });
});

test("a planilha modelo é importável como está: 5 cards ligados por ID; IDs 6 a 200 já vêm numerados e são ignorados", () => {
  const arq = modelo(db, admin, board.id);
  const cab = lerPlanilha(arq)[0].c.map((c) => c.v);
  assert.deepEqual(cab.slice(0, 7), ["ID", "Tipo *", "Título *", "Pai (ID)", "Status", "Responsáveis", "Descrição"]);
  const ids = lerPlanilha(arq).slice(1).map((l) => l.c[0].v);
  assert.equal(ids.length, 200); assert.equal(ids[0], "1"); assert.equal(ids[199], "200");
  assert.ok(cab.includes("Ambiente *") && cab.includes("Prioridade") && cab.includes("Data de entrega"));
  const antes = contar();
  const sim = importar(db, admin, board.id, arq, { simular: true });
  assert.equal(sim.ok, true, JSON.stringify(sim.erros));
  assert.equal(contar(), antes, "simulação não grava");
  const r = importar(db, admin, board.id, arq);
  assert.equal(r.ok, true);
  assert.equal(r.linhas.length, 5);
  assert.equal(contar(), antes + 5);
  const est = sv.estado(db, admin);
  const por = (t) => est.items.find((i) => i.titulo.startsWith("Exemplo: " + t));
  assert.equal(por("Migração de dados").parent, por("Migração para").id);
  assert.equal(por("Carga").parent, por("Migração de dados").id);
  assert.equal(por("Carga").campos.f_pts, 5);
  assert.equal(por("Unidade").campos[est.campos.find((c) => c.nome === "Ambiente").id], "DEV");
  assert.deepEqual(por("Migração para").resp, [admin.id]);
  assert.match(por("Migração para").desc, /apague-as/);
});

test("converte datas (serial do Excel e dd/mm/aaaa), números com vírgula, listas e usuários", () => {
  const cab = ["Tipo", "Título", "Pai", "Status", "Responsáveis", "Data de início", "Data fim", "Valor", "Story points"];
  // 46000 = 2025-12-09 no calendário do Excel
  const r = importar(db, admin, board.id, planilha([cab, ["User Story", "US com datas", "", "Em andamento", "rafa@t.com; Ana Admin", 46000, "31/12/2026", "R$ 1.234,50", "8"]]));
  assert.equal(r.ok, true, JSON.stringify(r.erros));
  const it = sv.estado(db, admin).items.find((i) => i.titulo === "US com datas");
  assert.equal(it.campos.f_ini, "2025-12-09");
  assert.equal(it.campos.f_ent, "2026-12-31");
  assert.equal(it.resp.length, 2);
  assert.equal(it.campos[sv.camposAtivos(db).find((c) => c.nome === "Valor").id], 1234.5);
  assert.equal(it.campos.f_pts, 8);
  assert.equal(board.id, it.boardId);
});

test("referência de pai por código existente e por título; ambiguidade e inexistente são erros", () => {
  const e1 = sv.criarCard(db, admin, { boardId: board.id, tipo: "EPIC", titulo: "Dup", col: sv.estado(db, admin).boards[0].colunas[0].id });
  sv.criarCard(db, admin, { boardId: board.id, tipo: "EPIC", titulo: "Dup", col: sv.estado(db, admin).boards[0].colunas[0].id });
  const num = db.prepare("SELECT num FROM itens WHERE id=?").get(e1).num;
  const cab = ["Tipo", "Título", "Pai"];
  const ok = importar(db, admin, board.id, planilha([cab, ["Feature", "F por código", `sap-${num}`]]));
  assert.equal(ok.ok, true, JSON.stringify(ok.erros));
  const amb = importar(db, admin, board.id, planilha([cab, ["Feature", "F ambígua", "Dup"]]));
  assert.match(amb.erros[0].mensagem, /ambíguo/);
  const nao = importar(db, admin, board.id, planilha([cab, ["Feature", "F órfã", "Não existe"]]));
  assert.match(nao.erros[0].mensagem, /não encontrado/);
});

test("tudo ou nada: erros por linha (com número da linha) e nenhum card é criado", () => {
  const antes = contar();
  const cab = ["Tipo", "Título", "Pai", "Status", "Ambiente", "Data fim", "Responsáveis", "Valor"];
  const r = importar(db, admin, board.id, planilha([
    cab,
    ["Epic", "Linha boa", "", "", "", "", "", ""],               // linha 2: ok
    ["Coisa", "Tipo errado", "", "", "", "", "", ""],            // linha 3
    ["Task", "Task sob Epic", "Linha boa", "", "", "", "", ""],  // linha 4: hierarquia
    ["Bug", "Bug sem ambiente", "", "", "", "", "", ""],         // linha 5: obrigatório
    ["Bug", "Bug ambiente ruim", "", "", "XYZ", "", "", ""],     // linha 6
    ["Epic", "Status ruim", "", "Inexistente", "", "", "", ""],  // linha 7
    ["Epic", "Data ruim", "", "", "", "32/13/2026", "", ""],     // linha 8
    ["Epic", "Resp ruim", "", "", "", "", "Fulano", ""],         // linha 9
    ["Epic", "Campo fora do tipo", "", "", "", "", "", "10"],    // linha 10: Valor só em User Story
    ["Epic", "", "", "", "", "", "", ""],                        // linha 11: sem título
  ]));
  assert.equal(r.ok, false);
  assert.equal(contar(), antes, "nada foi criado");
  const por = Object.fromEntries(r.erros.map((e) => [e.linha, e.mensagem]));
  assert.match(por[3], /Tipo "Coisa" inválido/);
  assert.match(por[4], /Task não pode ter Epic como pai/);
  assert.match(por[5], /campo obrigatório: Ambiente/);
  assert.match(por[6], /"XYZ" não está entre as opções/);
  assert.match(por[7], /Status "Inexistente"/);
  assert.match(por[8], /data inválida/);
  assert.match(por[9], /Responsável "Fulano"/);
  assert.match(por[10], /não se aplica a Epic/);
  assert.match(por[11], /Informe o título/);
  assert.equal(por[2], undefined);
});

test("cabeçalho: colunas desconhecidas geram aviso; Tipo e Título são obrigatórios; arquivo inválido", () => {
  const r = importar(db, admin, board.id, planilha([["Tipo", "Título", "Coluna Misteriosa"], ["Epic", "Com aviso", "x"]]));
  assert.equal(r.ok, true);
  assert.match(r.avisos[0], /Coluna Misteriosa/);
  assert.throws(() => importar(db, admin, board.id, planilha([["Título"], ["x"]])), /coluna "Tipo"/);
  assert.throws(() => importar(db, admin, board.id, Buffer.from("isto não é um xlsx")), /ZIP|xlsx/);
  assert.throws(() => importar(db, admin, board.id, planilha([["Tipo", "Título"]])), /Nenhuma linha/);
});

test("Leitor não pode importar (validado no servidor)", () => {
  assert.throws(() => importar(db, leitor, board.id, modelo(db, admin, board.id)), /Leitor/);
});

test("rotas HTTP: download do modelo e importação binária exigem cabeçalho de proteção", async () => {
  const srv = criarServidor(db, { semLogin: true });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://localhost:${srv.address().port}`;
  try {
    const m = await fetch(`${base}/api/modelo-importacao?boardId=${board.id}`);
    assert.equal(m.status, 200);
    assert.match(m.headers.get("content-disposition"), /modelo-importacao-cards\.xlsx/);
    const corpo = Buffer.from(await m.arrayBuffer());
    assert.equal(corpo.readUInt32LE(0), 0x04034b50); // assinatura ZIP
    const semCab = await fetch(`${base}/api/importar?boardId=${board.id}`, { method: "POST", body: corpo });
    assert.equal(semCab.status, 403);
    const antes = contar();
    const sim = await (await fetch(`${base}/api/importar?boardId=${board.id}&simular=1`, { method: "POST", headers: { "X-Requested-With": "quadros" }, body: corpo })).json();
    assert.equal(sim.ok, true); assert.equal(sim.estado, undefined); assert.equal(contar(), antes);
    const real = await (await fetch(`${base}/api/importar?boardId=${board.id}`, { method: "POST", headers: { "X-Requested-With": "quadros" }, body: corpo })).json();
    assert.equal(real.ok, true); assert.equal(contar(), antes + 5); assert.ok(real.estado.items.length >= antes + 5);
  } finally { srv.close(); }
});

test("Pai (ID): referência por número, em qualquer ordem (inclusive para baixo), com código existente e IDs ignorados quando sozinhos", () => {
  const cab = ["ID", "Tipo", "Título", "Pai (ID)"];
  const antes = contar();
  // a Task (ID 1) aponta para uma Story que aparece depois (ID 2), que aponta para a Feature (ID 3), que aponta para o Epic (ID 4)
  const r = importar(db, admin, board.id, planilha([cab,
    [1, "Task", "T por ID", 2], [2, "User Story", "S por ID", 3], [3, "Feature", "F por ID", 4], [4, "Epic", "E por ID", ""],
    [5], [6], [7, "", "", ""]]));
  assert.equal(r.ok, true, JSON.stringify(r.erros));
  assert.equal(r.total, 4, "linhas só com ID são ignoradas");
  assert.equal(contar(), antes + 4);
  const est = sv.estado(db, admin), por = (t) => est.items.find((i) => i.titulo === t);
  assert.equal(por("T por ID").parent, por("S por ID").id);
  assert.equal(por("S por ID").parent, por("F por ID").id);
  assert.equal(por("F por ID").parent, por("E por ID").id);
  // pai existente por código (texto) misturado com ID numérico, IDs como texto
  const cod = `SAP-${por("E por ID").num}`;
  const r2 = importar(db, admin, board.id, planilha([cab, ["a", "Feature", "F2 sob existente", cod], ["b", "User Story", "S2", "a"]]));
  assert.equal(r2.ok, true, JSON.stringify(r2.erros));
});

test("Pai (ID): erros claros para ID inexistente, repetido, circular, auto-referência e pai com erro", () => {
  const cab = ["ID", "Tipo", "Título", "Pai (ID)"];
  const antes = contar();
  const r = importar(db, admin, board.id, planilha([cab,
    [1, "Feature", "A", 99],            // linha 2: ID 99 não existe
    [2, "Epic", "B", ""],               // linha 3: ok
    [2, "Epic", "C", ""],               // linha 4: ID repetido
    [3, "Feature", "D", 3],             // linha 5: pai de si mesmo
    [4, "Feature", "E", 5],             // linha 6: ciclo 4 <-> 5
    [5, "Feature", "F", 4],             // linha 7
    [6, "User Story", "G", 1],          // linha 8: pai (ID 1) tem erro
  ]));
  assert.equal(r.ok, false);
  assert.equal(contar(), antes);
  const msgs = r.erros.map((e) => `${e.linha}:${e.mensagem}`).join("\n");
  assert.match(msgs, /2:Pai \(ID 99\) não encontrado/);
  assert.match(msgs, /4:ID 2 repetido \(já usado na linha 3\)/);
  assert.match(msgs, /5:Uma linha não pode ser pai dela mesma/);
  assert.match(msgs, /Referência circular/);
  assert.match(msgs, /8:O pai \(ID 1, linha 2\) tem erro/);
});

test("o modelo traz listas suspensas (Tipo, Status e campos Lista) ligadas à aba Listas", async () => {
  const { lerZip } = await import("../server/xlsx.js");
  const arq = lerZip(modelo(db, admin, board.id));
  const sheet = arq.get("xl/worksheets/sheet1.xml").toString("utf8");
  assert.match(sheet, /sqref="B2:B201"[^>]*><formula1>Listas!\$A\$2:\$A\$7</);
  assert.match(sheet, /sqref="E2:E201"[^>]*><formula1>Listas!\$B\$2:\$B\$6</);
  assert.match(sheet, /type="list"/);
  const l = arq.get("xl/worksheets/sheet3.xml").toString("utf8");
  assert.ok(l.includes("User Story") && l.includes("Homologação"));
});

test("importa Initiative › Epic por Pai (ID) e aceita o nome em português (Iniciativa)", () => {
  const cab = ["ID", "Tipo", "Título", "Pai (ID)"];
  const antes = contar();
  const r = importar(db, admin, board.id, planilha([cab,
    [1, "Initiative", "Transformação Digital", ""], [2, "Iniciativa", "Segunda iniciativa", ""],
    [3, "Epic", "Epic da primeira", 1], [4, "Feature", "Feature do epic", 3]]));
  assert.equal(r.ok, true, JSON.stringify(r.erros));
  assert.equal(contar(), antes + 4);
  const est = sv.estado(db, admin), por = (t) => est.items.find((i) => i.titulo === t);
  assert.equal(por("Transformação Digital").tipo, "INITIATIVE");
  assert.equal(por("Segunda iniciativa").tipo, "INITIATIVE");
  assert.equal(por("Epic da primeira").parent, por("Transformação Digital").id);
  const ruim = importar(db, admin, board.id, planilha([cab, [1, "Feature", "F", ""], [2, "Initiative", "I sob feature", 1]]), { simular: true });
  assert.equal(ruim.ok, false);
});
