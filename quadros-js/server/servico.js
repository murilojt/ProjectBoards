// Casos de uso: cada função valida permissões e regras e altera o banco numa transação.
import { agora, novoId, transacao, hashSenha, salvarLinhaBase } from "./db.js";
import { CATEGORIAS, ErroRegra, NOMES, PAPEIS, TIPOS, TIPOS_DADO, exigirAdmin, exigirEdicao, faltantes, normalizarValor, validarPai } from "./dominio.js";

const j = (s, padrao) => { try { return s ? JSON.parse(s) : padrao; } catch { return padrao; } };
const texto = (v, max, nome) => {
  const s = String(v ?? "").trim();
  if (!s) throw new ErroRegra(`Informe ${nome}.`);
  if (s.length > max) throw new ErroRegra(`${nome[0].toUpperCase() + nome.slice(1)} deve ter até ${max} caracteres.`);
  return s;
};
const log = (db, itemId, usuarioId, acao) => db.prepare("INSERT INTO historico (item_id,usuario_id,acao,criado) VALUES (?,?,?,?)").run(itemId, usuarioId, acao, agora());

export const camposAtivos = (db) => db.prepare("SELECT * FROM campos WHERE excluido_em IS NULL ORDER BY criado, rowid").all().map(mapCampo);
function mapCampo(c) {
  const o = { id: c.id, nome: c.nome, tipo: c.tipo, sistema: !!c.sistema, card: !!c.card, tipos: j(c.tipos, {}) };
  if (c.opcoes) o.opcoes = j(c.opcoes, []);
  if (c.expr) o.expr = c.expr;
  return o;
}
export const idsUsuarios = (db) => new Set(db.prepare("SELECT id FROM usuarios WHERE ativo=1").all().map((u) => u.id));

function obterItem(db, id) {
  const it = db.prepare("SELECT * FROM itens WHERE id=?").get(id);
  if (!it) throw new ErroRegra("Card não encontrado.", 404);
  return it;
}
export function obterBoard(db, id) {
  const b = db.prepare("SELECT * FROM boards WHERE id=?").get(id);
  if (!b) throw new ErroRegra("Board não encontrado.", 404);
  return { ...b, vis: j(b.vis, {}) };
}
const colunaDoBoard = (db, colId, boardId) => {
  const c = db.prepare("SELECT * FROM colunas WHERE id=? AND board_id=?").get(colId, boardId);
  if (!c) throw new ErroRegra("Coluna inválida para este board.");
  return c;
};

/* ===== Leitura: estado completo no formato consumido pelo frontend ===== */
export function estado(db, u) {
  const adm = u.papel === "ADMIN";
  const users = db.prepare("SELECT id,nome,email,papel,cor,ativo FROM usuarios WHERE ativo=1 ORDER BY nome").all()
    .map((x) => (adm ? { id: x.id, nome: x.nome, cor: x.cor, email: x.email, papel: x.papel } : { id: x.id, nome: x.nome, cor: x.cor }));
  const colunas = db.prepare("SELECT * FROM colunas ORDER BY board_id, ordem").all();
  const boards = db.prepare("SELECT * FROM boards ORDER BY criado, rowid").all().map((b) => ({
    id: b.id, nome: b.nome, prefixo: b.prefixo, cor: b.cor, prox: b.prox, vis: j(b.vis, {}),
    colunas: colunas.filter((c) => c.board_id === b.id).map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, cat: c.cat, wip: c.wip })),
  }));
  const resp = new Map(), coms = new Map(), hist = new Map();
  for (const r of db.prepare("SELECT item_id,usuario_id FROM responsaveis").all()) (resp.get(r.item_id) ?? resp.set(r.item_id, []).get(r.item_id)).push(r.usuario_id);
  for (const c of db.prepare("SELECT item_id,usuario_id,texto,criado FROM comentarios ORDER BY criado, rowid").all()) (coms.get(c.item_id) ?? coms.set(c.item_id, []).get(c.item_id)).push({ q: c.usuario_id, x: c.texto, t: c.criado });
  for (const h of db.prepare("SELECT item_id,usuario_id,acao,criado FROM historico ORDER BY criado DESC, id DESC").all()) {
    const l = hist.get(h.item_id) ?? hist.set(h.item_id, []).get(h.item_id);
    if (l.length < 60) l.push({ q: h.usuario_id, a: h.acao, t: h.criado });
  }
  const items = db.prepare("SELECT * FROM itens ORDER BY ordem, rowid").all().map((i) => ({
    id: i.id, boardId: i.board_id, num: i.num, tipo: i.tipo, titulo: i.titulo, desc: i.descricao, col: i.coluna_id,
    parent: i.parent_id, resp: resp.get(i.id) ?? [], campos: j(i.valores, {}), ordem: i.ordem, criado: i.criado, atual: i.atualizado,
    coms: coms.get(i.id) ?? [], hist: hist.get(i.id) ?? [],
  }));
  const linhasBase = db.prepare("SELECT * FROM linhas_base ORDER BY criada, rowid").all().map((l) => ({ id: l.id, boardId: l.board_id, nome: l.nome, autor: l.autor, criada: l.criada, dados: j(l.dados, {}) }));
  const pr = db.prepare("SELECT json FROM prefs WHERE usuario_id=?").get(u.id);
  return { linhasBase, eu: { id: u.id, nome: u.nome, papel: u.papel }, users, boards, items, campos: camposAtivos(db), prefs: j(pr?.json, {}) };
}

/* ===== Data de entrega automática (ao fechar o card) ===== */
const hojeLocal = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD no fuso do servidor

/** Aplica a regra da "Data de entrega" (campo f_conc): entrou numa coluna Concluído => data de hoje; saiu => limpa. */
function ajustarConclusao(db, tipo, valores, catAntes, catDepois) {
  const campo = camposAtivos(db).find((c) => c.id === "f_conc");
  if (!campo || !campo.tipos?.[tipo]?.ativo) return valores;
  const out = { ...valores };
  if (catDepois === "CONCLUIDO" && catAntes !== "CONCLUIDO") out.f_conc = hojeLocal();
  else if (catDepois !== "CONCLUIDO" && catAntes === "CONCLUIDO") delete out.f_conc;
  return out;
}

/* ===== Cards ===== */
export function criarCard(db, u, d) {
  exigirEdicao(u);
  return transacao(db, () => criarCardSemTransacao(db, u, d));
}

/** Mesma regra de criarCard, para uso dentro de uma transação já aberta (ex.: importação). */
export function criarCardSemTransacao(db, u, d) {
  {
    const board = obterBoard(db, d.boardId);
    if (!TIPOS.includes(d.tipo)) throw new ErroRegra("Tipo de card inválido.");
    const titulo = texto(d.titulo, 200, "o título");
    const pai = d.parent ? obterItem(db, d.parent) : null;
    validarPai(d.tipo, pai, board.id);
    const col = colunaDoBoard(db, d.col, board.id);
    const campos = camposAtivos(db);
    let valores = limparValores(db, campos, d.tipo, d.campos ?? {});
    if (col.cat === "CONCLUIDO" && !valores.f_conc) valores = ajustarConclusao(db, d.tipo, valores, null, "CONCLUIDO");
    const falta = faltantes(campos, board, d.tipo, valores);
    if (falta) throw new ErroRegra(falta);
    const resp = validarResp(db, d.resp);
    const t = agora();
    const ordem = (db.prepare("SELECT COALESCE(MAX(ordem),0)+1 AS o FROM itens").get().o);
    const id = novoId("i");
    db.prepare("UPDATE boards SET prox=prox+1 WHERE id=?").run(board.id);
    db.prepare("INSERT INTO itens (id,board_id,num,tipo,titulo,descricao,coluna_id,parent_id,ordem,valores,criado,atualizado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(id, board.id, board.prox, d.tipo, titulo, "", col.id, pai?.id ?? null, ordem, JSON.stringify(valores), t, t);
    for (const r of resp) db.prepare("INSERT INTO responsaveis (item_id,usuario_id) VALUES (?,?)").run(id, r);
    log(db, id, u.id, "criou o card");
    return id;
  }
}

function validarResp(db, resp) {
  const lista = [...new Set(Array.isArray(resp) ? resp : [])];
  const ids = idsUsuarios(db);
  if (lista.some((r) => !ids.has(r))) throw new ErroRegra("Responsável inválido.");
  return lista;
}
/** Remove valores de campos inexistentes/inativos no tipo e normaliza os demais. Fórmulas não são gravadas. */
function limparValores(db, campos, tipo, entrada) {
  const ids = idsUsuarios(db), out = {};
  for (const c of campos) {
    if (!c.tipos?.[tipo]?.ativo || c.tipo === "FORMULA" || !(c.id in entrada)) continue;
    const v = normalizarValor(c, entrada[c.id], ids);
    if (v !== null && !(c.tipo === "CHECKBOX" && v === false)) out[c.id] = v;
  }
  return out;
}

export function atualizarCard(db, u, id, d) {
  exigirEdicao(u);
  transacao(db, () => atualizarCardSemTransacao(db, u, id, d));
}

/** Mesma regra de atualizarCard, para uso dentro de uma transação já aberta (ex.: reimportação). */
export function atualizarCardSemTransacao(db, u, id, d) {
  {
    const it = obterItem(db, id);
    const sets = [], vals = [];
    if (d.titulo !== undefined) {
      const t = texto(d.titulo, 200, "o título");
      if (t !== it.titulo) { sets.push("titulo=?"); vals.push(t); log(db, id, u.id, "alterou o título"); }
    }
    if (d.desc !== undefined) {
      const t = String(d.desc ?? "");
      if (t.length > 20000) throw new ErroRegra("A descrição é muito longa.");
      if (t !== it.descricao) { sets.push("descricao=?"); vals.push(t); log(db, id, u.id, "alterou a descrição"); }
    }
    if (d.parent !== undefined) {
      const pai = d.parent ? obterItem(db, d.parent) : null;
      if (pai?.id === id) throw new ErroRegra("Um card não pode ser pai de si mesmo.");
      validarPai(it.tipo, pai, it.board_id);
      if ((pai?.id ?? null) !== it.parent_id) { sets.push("parent_id=?"); vals.push(pai?.id ?? null); log(db, id, u.id, "alterou o item pai"); }
    }
    if (d.resp !== undefined) {
      const resp = validarResp(db, d.resp);
      db.prepare("DELETE FROM responsaveis WHERE item_id=?").run(id);
      for (const r of resp) db.prepare("INSERT INTO responsaveis (item_id,usuario_id) VALUES (?,?)").run(id, r);
      log(db, id, u.id, "alterou os responsáveis");
    }
    if (d.campos !== undefined) {
      const atuais = j(it.valores, {});
      const campos = camposAtivos(db), ids = idsUsuarios(db);
      for (const [cid, bruto] of Object.entries(d.campos ?? {})) {
        const c = campos.find((x) => x.id === cid);
        if (!c || !c.tipos?.[it.tipo]?.ativo) throw new ErroRegra("Campo não disponível para este tipo de card.");
        if (c.tipo === "FORMULA") continue;
        const v = normalizarValor(c, bruto, ids);
        if (v === null || (c.tipo === "CHECKBOX" && v === false)) {
          if (c.tipos[it.tipo].obrig) throw new ErroRegra(`O campo "${c.nome}" é obrigatório.`);
          delete atuais[cid];
        } else atuais[cid] = v;
        log(db, id, u.id, `alterou o campo ${c.nome}`);
      }
      sets.push("valores=?"); vals.push(JSON.stringify(atuais));
    }
    sets.push("atualizado=?"); vals.push(agora());
    db.prepare(`UPDATE itens SET ${sets.join(",")} WHERE id=?`).run(...vals, id);
  }
}

/** Troca a coluna (status) sem reordenar o board, aplicando a regra da Data de entrega. */
export function mudarColunaSemTransacao(db, u, id, colId) {
  const it = obterItem(db, id);
  if (it.coluna_id === colId) return;
  const destino = colunaDoBoard(db, colId, it.board_id);
  const origem = db.prepare("SELECT nome,cat FROM colunas WHERE id=?").get(it.coluna_id);
  const valores = ajustarConclusao(db, it.tipo, j(it.valores, {}), origem?.cat, destino.cat);
  db.prepare("UPDATE itens SET coluna_id=?, valores=?, atualizado=? WHERE id=?").run(destino.id, JSON.stringify(valores), agora(), id);
  log(db, id, u.id, `alterou o status (${origem?.nome} → ${destino.nome})`);
}

export function moverCard(db, u, id, { col, antesDe }) {
  exigirEdicao(u);
  transacao(db, () => {
    const it = obterItem(db, id);
    const destino = colunaDoBoard(db, col, it.board_id);
    const origem = db.prepare("SELECT nome,cat FROM colunas WHERE id=?").get(it.coluna_id);
    // reordena o board inteiro: remove o card e insere antes do alvo (ou no fim)
    const ordem = db.prepare("SELECT id FROM itens ORDER BY ordem, rowid").all().map((x) => x.id).filter((x) => x !== id);
    let idx = antesDe ? ordem.indexOf(antesDe) : -1;
    if (idx < 0) idx = ordem.length;
    ordem.splice(idx, 0, id);
    const up = db.prepare("UPDATE itens SET ordem=? WHERE id=?");
    ordem.forEach((x, k) => up.run(k + 1, x));
    const valoresNovos = ajustarConclusao(db, it.tipo, j(it.valores, {}), origem?.cat, destino.cat);
    db.prepare("UPDATE itens SET coluna_id=?, valores=?, atualizado=? WHERE id=?").run(destino.id, JSON.stringify(valoresNovos), agora(), id);
    if (origem && destino.id !== it.coluna_id) log(db, id, u.id, `alterou o status (${origem.nome} → ${destino.nome})`);
  });
}

export function excluirCard(db, u, id, modo) {
  exigirEdicao(u);
  transacao(db, () => {
    obterItem(db, id);
    const ids = [id];
    if (modo === "filhos") {
      let nivel = [id];
      while (nivel.length) {
        nivel = nivel.flatMap((p) => db.prepare("SELECT id FROM itens WHERE parent_id=?").all(p).map((x) => x.id));
        ids.push(...nivel);
      }
    }
    for (const x of ids) db.prepare("DELETE FROM itens WHERE id=?").run(x); // filhos "desvinculados" ficam sem pai (ON DELETE SET NULL)
  });
}

export function comentar(db, u, id, textoBruto) {
  exigirEdicao(u);
  transacao(db, () => {
    obterItem(db, id);
    const t = texto(textoBruto, 5000, "o comentário");
    db.prepare("INSERT INTO comentarios (id,item_id,usuario_id,texto,criado) VALUES (?,?,?,?,?)").run(novoId("m"), id, u.id, t, agora());
    log(db, id, u.id, "comentou");
    db.prepare("UPDATE itens SET atualizado=? WHERE id=?").run(agora(), id);
  });
}

/* ===== Boards e colunas ===== */
const COLUNAS_PADRAO = [["A fazer", "#6B7280", "PENDENTE", null], ["Em andamento", "#B45309", "EM_PROGRESSO", 5], ["Em revisão", "#92400E", "EM_PROGRESSO", null], ["Homologação", "#5B21B6", "EM_PROGRESSO", null], ["Concluído", "#0F766E", "CONCLUIDO", null]];

export function criarBoard(db, u, { nome, prefixo }) {
  exigirAdmin(u);
  return transacao(db, () => {
    const n = texto(nome, 80, "o nome do board");
    const p = String(prefixo ?? "").trim().toUpperCase();
    if (!/^[A-Z]{2,6}$/.test(p)) throw new ErroRegra("Use de 2 a 6 letras no prefixo.");
    if (db.prepare("SELECT 1 FROM boards WHERE prefixo=?").get(p)) throw new ErroRegra("Esse prefixo já está em uso.");
    const id = novoId("b");
    db.prepare("INSERT INTO boards (id,nome,prefixo,cor,prox,vis,criado) VALUES (?,?,?,?,1,'{}',?)").run(id, n, p, "#0F766E", agora());
    COLUNAS_PADRAO.forEach(([nm, cor, cat, wip], k) => db.prepare("INSERT INTO colunas (id,board_id,nome,cor,cat,wip,ordem) VALUES (?,?,?,?,?,?,?)").run(novoId("c"), id, nm, cor, cat, wip, k));
    return id;
  });
}

export function adicionarColuna(db, u, boardId) {
  exigirAdmin(u);
  obterBoard(db, boardId);
  const ordem = db.prepare("SELECT COALESCE(MAX(ordem),-1)+1 AS o FROM colunas WHERE board_id=?").get(boardId).o;
  db.prepare("INSERT INTO colunas (id,board_id,nome,cor,cat,wip,ordem) VALUES (?,?,?,?,?,?,?)").run(novoId("c"), boardId, "Nova coluna", "#6B7280", "PENDENTE", null, ordem);
}

export function atualizarColuna(db, u, id, d) {
  exigirAdmin(u);
  const c = db.prepare("SELECT * FROM colunas WHERE id=?").get(id);
  if (!c) throw new ErroRegra("Coluna não encontrada.", 404);
  const nome = d.nome !== undefined ? texto(d.nome, 40, "o nome da coluna") : c.nome;
  const cat = d.cat !== undefined ? d.cat : c.cat;
  if (!CATEGORIAS.includes(cat)) throw new ErroRegra("Categoria de status inválida.");
  let wip = c.wip;
  if (d.wip !== undefined) {
    wip = d.wip == null || d.wip === "" ? null : Math.floor(Number(d.wip));
    if (wip !== null && (!Number.isFinite(wip) || wip < 1 || wip > 999)) throw new ErroRegra("O limite WIP deve ser um inteiro maior que zero.");
  }
  db.prepare("UPDATE colunas SET nome=?,cat=?,wip=? WHERE id=?").run(nome, cat, wip, id);
}

export function visibilidadeCampo(db, u, boardId, { campoId, form, card }) {
  exigirAdmin(u);
  const b = obterBoard(db, boardId);
  if (!db.prepare("SELECT 1 FROM campos WHERE id=? AND excluido_em IS NULL").get(campoId)) throw new ErroRegra("Campo não encontrado.", 404);
  const v = (b.vis[campoId] ??= {});
  if (typeof form === "boolean") v.form = form;
  if (typeof card === "boolean") v.card = card;
  db.prepare("UPDATE boards SET vis=? WHERE id=?").run(JSON.stringify(b.vis), boardId);
}

/* ===== Campos personalizados (somente Admin; exclusão lógica) ===== */
export function criarCampo(db, u, d) {
  exigirAdmin(u);
  const nome = texto(d.nome, 60, "o nome do campo");
  if (!TIPOS_DADO.includes(d.tipo)) throw new ErroRegra("Tipo de dado inválido.");
  if (camposAtivos(db).some((c) => c.nome.toLowerCase() === nome.toLowerCase())) throw new ErroRegra("Já existe um campo com esse nome.");
  let opcoes = null, expr = null;
  if (d.tipo === "LISTA" || d.tipo === "MULTISSELECAO") {
    opcoes = [...new Set((d.opcoes ?? []).map((o) => String(o).trim()).filter(Boolean))];
    if (!opcoes.length) throw new ErroRegra("Informe ao menos uma opção.");
  }
  if (d.tipo === "FORMULA") { expr = String(d.expr ?? "").trim(); if (!expr) throw new ErroRegra("Informe a fórmula."); }
  const sistema = !!d.sistema;
  const lista = sistema ? TIPOS : (d.tipos ?? []).filter((t) => TIPOS.includes(t));
  if (!lista.length) throw new ErroRegra("Selecione ao menos um tipo de card.");
  const tipos = Object.fromEntries(lista.map((t) => [t, { ativo: true, obrig: !!d.obrig && !sistema && d.tipo !== "FORMULA" }]));
  const id = novoId("f");
  db.prepare("INSERT INTO campos (id,nome,tipo,opcoes,expr,sistema,card,tipos,criado) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(id, nome, d.tipo, opcoes && JSON.stringify(opcoes), expr, sistema ? 1 : 0, 0, JSON.stringify(tipos), agora());
}

export function celulaCampo(db, u, id, { tipo, ativo, obrig }) {
  exigirAdmin(u);
  const c = db.prepare("SELECT * FROM campos WHERE id=? AND excluido_em IS NULL").get(id);
  if (!c) throw new ErroRegra("Campo não encontrado.", 404);
  if (!TIPOS.includes(tipo)) throw new ErroRegra("Tipo de card inválido.");
  const tipos = j(c.tipos, {});
  if (typeof ativo === "boolean") tipos[tipo] = { ativo, obrig: false };
  if (typeof obrig === "boolean") {
    if (!tipos[tipo]?.ativo) throw new ErroRegra("Ative o campo para este tipo antes de torná-lo obrigatório.");
    if (c.sistema && obrig) throw new ErroRegra("Campos padrão do sistema não podem ser obrigatórios.");
    tipos[tipo].obrig = obrig;
  }
  db.prepare("UPDATE campos SET tipos=? WHERE id=?").run(JSON.stringify(tipos), id);
}

export function excluirCampo(db, u, id) {
  exigirAdmin(u);
  const c = db.prepare("SELECT * FROM campos WHERE id=? AND excluido_em IS NULL").get(id);
  if (!c) throw new ErroRegra("Campo não encontrado.", 404);
  if (c.sistema) throw new ErroRegra("Campos padrão do sistema não podem ser excluídos.");
  db.prepare("UPDATE campos SET excluido_em=? WHERE id=?").run(agora(), id); // valores preservados nos cards
}

/* ===== Usuários ===== */
const CORES = ["#0F766E", "#B45309", "#4338CA", "#BE185D", "#0369A1", "#7C3AED", "#15803D"];
export function criarUsuario(db, u, d) {
  exigirAdmin(u);
  const nome = texto(d.nome, 80, "o nome");
  const email = texto(d.email, 120, "o e-mail").toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new ErroRegra("E-mail inválido.");
  if (String(d.senha ?? "").length < 8) throw new ErroRegra("A senha deve ter ao menos 8 caracteres.");
  if (!PAPEIS.includes(d.papel)) throw new ErroRegra("Perfil inválido.");
  if (db.prepare("SELECT 1 FROM usuarios WHERE email=?").get(email)) throw new ErroRegra("Já existe um usuário com esse e-mail.");
  const n = db.prepare("SELECT COUNT(*) AS n FROM usuarios").get().n;
  db.prepare("INSERT INTO usuarios (id,nome,email,senha_hash,papel,cor,criado) VALUES (?,?,?,?,?,?,?)")
    .run(novoId("u"), nome, email, hashSenha(d.senha), d.papel, CORES[n % CORES.length], agora());
}

export function atualizarUsuario(db, u, id, d) {
  exigirAdmin(u);
  const alvo = db.prepare("SELECT * FROM usuarios WHERE id=?").get(id);
  if (!alvo) throw new ErroRegra("Usuário não encontrado.", 404);
  if (!PAPEIS.includes(d.papel)) throw new ErroRegra("Perfil inválido.");
  if (alvo.papel === "ADMIN" && d.papel !== "ADMIN" && db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE papel='ADMIN' AND ativo=1").get().n <= 1)
    throw new ErroRegra("Deve existir ao menos um administrador.");
  db.prepare("UPDATE usuarios SET papel=? WHERE id=?").run(d.papel, id);
}

/* ===== Preferências do usuário (visão, nível, zoom...) ===== */
export function salvarPrefs(db, u, prefs) {
  const s = JSON.stringify(prefs && typeof prefs === "object" ? prefs : {});
  if (s.length > 8000) throw new ErroRegra("Preferências muito grandes.");
  db.prepare("INSERT INTO prefs (usuario_id,json) VALUES (?,?) ON CONFLICT(usuario_id) DO UPDATE SET json=excluded.json").run(u.id, s);
}

export { NOMES };

/* ===== Linhas de base ===== */
export function criarLinhaBase(db, u, boardId, nome) {
  exigirEdicao(u);
  return transacao(db, () => { obterBoard(db, boardId); return { id: salvarLinhaBase(db, boardId, nome, u.nome) }; });
}
export function excluirLinhaBase(db, u, id) {
  exigirAdmin(u);
  transacao(db, () => {
    const l = db.prepare("SELECT * FROM linhas_base WHERE id=?").get(id);
    if (!l) throw new ErroRegra("Linha de base não encontrada.", 404);
    const primeira = db.prepare("SELECT id FROM linhas_base WHERE board_id=? ORDER BY criada, rowid LIMIT 1").get(l.board_id);
    if (primeira.id === id) throw new ErroRegra("A primeira linha de base (original) não pode ser excluída.");
    db.prepare("DELETE FROM linhas_base WHERE id=?").run(id);
  });
}
