import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const novoId = (p) => p + randomBytes(6).toString("hex");
export const agora = () => Date.now();

export function hashSenha(senha) {
  const sal = randomBytes(16).toString("hex");
  return `scrypt$${sal}$${scryptSync(senha, sal, 64).toString("hex")}`;
}
export function confereSenha(senha, hash) {
  const [alg, sal, h] = String(hash).split("$");
  if (alg !== "scrypt" || !sal || !h) return false;
  const a = Buffer.from(h, "hex"), b = scryptSync(senha, sal, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}

const ESQUEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  senha_hash TEXT NOT NULL, papel TEXT NOT NULL CHECK (papel IN ('ADMIN','MEMBRO','LEITOR')),
  cor TEXT NOT NULL DEFAULT '#0F766E', ativo INTEGER NOT NULL DEFAULT 1, criado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessoes (
  token TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, expira INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS prefs (usuario_id TEXT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS boards (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, prefixo TEXT NOT NULL UNIQUE, cor TEXT NOT NULL DEFAULT '#0F766E',
  prox INTEGER NOT NULL DEFAULT 1, vis TEXT NOT NULL DEFAULT '{}', criado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS colunas (
  id TEXT PRIMARY KEY, board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE, nome TEXT NOT NULL,
  cor TEXT NOT NULL, cat TEXT NOT NULL CHECK (cat IN ('PENDENTE','EM_PROGRESSO','CONCLUIDO')), wip INTEGER, ordem INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS campos (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL, opcoes TEXT, expr TEXT,
  sistema INTEGER NOT NULL DEFAULT 0, card INTEGER NOT NULL DEFAULT 0, tipos TEXT NOT NULL DEFAULT '{}',
  excluido_em INTEGER, criado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS itens (
  id TEXT PRIMARY KEY, board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE, num INTEGER NOT NULL,
  tipo TEXT NOT NULL, titulo TEXT NOT NULL, descricao TEXT NOT NULL DEFAULT '',
  coluna_id TEXT NOT NULL REFERENCES colunas(id), parent_id TEXT REFERENCES itens(id) ON DELETE SET NULL,
  ordem REAL NOT NULL, valores TEXT NOT NULL DEFAULT '{}', criado INTEGER NOT NULL, atualizado INTEGER NOT NULL,
  UNIQUE (board_id, num));
CREATE INDEX IF NOT EXISTS ix_itens_board ON itens(board_id, coluna_id, ordem);
CREATE INDEX IF NOT EXISTS ix_itens_parent ON itens(parent_id);
CREATE TABLE IF NOT EXISTS responsaveis (
  item_id TEXT NOT NULL REFERENCES itens(id) ON DELETE CASCADE, usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, usuario_id));
CREATE TABLE IF NOT EXISTS comentarios (
  id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES itens(id) ON DELETE CASCADE,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id), texto TEXT NOT NULL, criado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS linhas_base (
  id TEXT PRIMARY KEY, board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE, nome TEXT NOT NULL,
  autor TEXT NOT NULL DEFAULT '', criada INTEGER NOT NULL, dados TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS historico (
  id INTEGER PRIMARY KEY AUTOINCREMENT, item_id TEXT NOT NULL REFERENCES itens(id) ON DELETE CASCADE,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id), acao TEXT NOT NULL, criado INTEGER NOT NULL);
`;

const TODOS = ["INITIATIVE", "EPIC", "FEATURE", "USER_STORY", "TASK", "BUG"];
const tiposAtivos = (l) => Object.fromEntries(l.map((t) => [t, { ativo: true, obrig: false }]));
const CAMPOS_PADRAO = [
  { id: "f_prio", nome: "Prioridade", tipo: "LISTA", opcoes: ["Alta", "Média", "Baixa"], card: 1, tipos: tiposAtivos(TODOS) },
  { id: "f_pts", nome: "Story points", tipo: "NUMERO", card: 1, tipos: tiposAtivos(["USER_STORY", "TASK", "BUG"]) },
  { id: "f_ini", nome: "Data de início", tipo: "DATA", card: 1, tipos: tiposAtivos(TODOS) },
  { id: "f_ent", nome: "Data fim", tipo: "DATA", card: 1, tipos: tiposAtivos(TODOS) },
  // Data de entrega: preenchida automaticamente quando o card vai para uma coluna Concluído (editável)
  { id: "f_conc", nome: "Data de entrega", tipo: "DATA", card: 1, tipos: tiposAtivos(TODOS) },
];

export function abrirBanco(arquivo = ":memory:") {
  if (arquivo !== ":memory:") mkdirSync(dirname(arquivo), { recursive: true });
  const db = new DatabaseSync(arquivo);
  db.exec(ESQUEMA);
  return db;
}

/* ===== Linhas de base: fotografia das datas planejadas (início e fim) de todos os cards de um board ===== */
export function fotoDatas(db, boardId) {
  const r = {};
  for (const i of db.prepare("SELECT id,valores FROM itens WHERE board_id=?").all(boardId)) {
    let v = {}; try { v = JSON.parse(i.valores || "{}"); } catch {}
    if (v.f_ini || v.f_ent) r[i.id] = [v.f_ini ?? null, v.f_ent ?? null];
  }
  return r;
}
export function salvarLinhaBase(db, boardId, nome, autor = "") {
  const n = db.prepare("SELECT COUNT(*) AS n FROM linhas_base WHERE board_id=?").get(boardId).n;
  const id = novoId("lb");
  db.prepare("INSERT INTO linhas_base (id,board_id,nome,autor,criada,dados) VALUES (?,?,?,?,?,?)")
    .run(id, boardId, (String(nome ?? "").trim() || `Linha de base ${n + 1}`).slice(0, 80), autor, agora(), JSON.stringify(fotoDatas(db, boardId)));
  return id;
}
/** A primeira linha de base é a do primeiro cronograma que entrou no board; só é criada se já houver cards com datas. */
export function garantirLinhaBase1(db, boardId, autor = "") {
  if (db.prepare("SELECT 1 FROM linhas_base WHERE board_id=? LIMIT 1").get(boardId)) return null;
  if (!Object.keys(fotoDatas(db, boardId)).length) return null;
  return salvarLinhaBase(db, boardId, "Linha de base 1 (original)", autor);
}

/** Executa fn dentro de uma transação (rollback em caso de erro). */
export function transacao(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
}

/** Idempotente: cria o admin inicial e os campos padrão do sistema. Não cria cards de exemplo. */
export function semear(db, { email, senha, nome = "Administrador" }) {
  const t = agora();
  if (!db.prepare("SELECT 1 FROM usuarios WHERE papel='ADMIN' LIMIT 1").get()) {
    db.prepare("INSERT INTO usuarios (id,nome,email,senha_hash,papel,cor,criado) VALUES (?,?,?,?,?,?,?)")
      .run(novoId("u"), nome, email, hashSenha(senha), "ADMIN", "#0F766E", t);
  }
  // migração de bancos criados antes dos nomes atuais: f_ent passou a "Data fim"; f_conc é a "Data de entrega"
  db.prepare("UPDATE campos SET nome='Data fim' WHERE id='f_ent' AND nome='Data de entrega'").run();
  db.prepare("UPDATE campos SET nome='Data de entrega' WHERE id='f_conc' AND nome='Data de conclusão'").run();
  // as datas do cronograma aparecem na face do card por padrão (cada board pode ocultá-las em Personalizar)
  db.prepare("UPDATE campos SET card=1 WHERE id IN ('f_ini','f_ent','f_conc') AND card=0 AND excluido_em IS NULL").run();
  // Prioridade e as três datas do cronograma valem para todos os tipos de card, inclusive Initiative (chaves já existentes são preservadas)
  for (const r of db.prepare("SELECT id,tipos FROM campos WHERE id IN ('f_prio','f_ini','f_ent','f_conc')").all()) {
    const t = JSON.parse(r.tipos);
    let mudou = false;
    for (const tp of TODOS) if (!t[tp]) { t[tp] = { ativo: true, obrig: false }; mudou = true; }
    if (mudou) db.prepare("UPDATE campos SET tipos=? WHERE id=?").run(JSON.stringify(t), r.id);
  }
  const ins = db.prepare("INSERT OR IGNORE INTO campos (id,nome,tipo,opcoes,expr,sistema,card,tipos,criado) VALUES (?,?,?,?,?,1,?,?,?)");
  for (const c of CAMPOS_PADRAO) ins.run(c.id, c.nome, c.tipo, c.opcoes ? JSON.stringify(c.opcoes) : null, null, c.card, JSON.stringify(c.tipos), t);
  for (const b of db.prepare("SELECT id FROM boards").all()) garantirLinhaBase1(db, b.id, "migração");
}
