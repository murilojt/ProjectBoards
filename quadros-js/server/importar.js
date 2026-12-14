// Importação de cards a partir de uma planilha Excel (.xlsx): 1 linha = 1 card, 1 coluna = 1 campo.
import { agora, garantirLinhaBase1, salvarLinhaBase } from "./db.js";
import { ErroRegra, NOMES, PAI, TIPOS, exigirEdicao } from "./dominio.js";
import { atualizarCardSemTransacao, camposAtivos, criarCardSemTransacao, mudarColunaSemTransacao, obterBoard } from "./servico.js";
import { criarXlsx, lerPlanilha } from "./xlsx.js";

const MAX_LINHAS = 2000;
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const TIPO_POR_NOME = { initiative: "INITIATIVE", iniciativa: "INITIATIVE", epic: "EPIC", feature: "FEATURE", userstory: "USER_STORY", us: "USER_STORY", historia: "USER_STORY", historiadeusuario: "USER_STORY", task: "TASK", tarefa: "TASK", bug: "BUG" };
const COLUNAS_FIXAS = { codigo: "codigo", id: "id", paiid: "pai", idpai: "pai", tipo: "tipo", titulo: "titulo", pai: "pai", status: "status", responsaveis: "resp", responsavel: "resp", descricao: "desc" };
const IGNORADAS = new Set(["iniciobase", "fimbase", "desvio"]); // colunas informativas da exportação
const ROTULO_TIPO_DADO = { TEXTO_CURTO: "Texto curto", TEXTO_LONGO: "Texto longo", NUMERO: "Número", DATA: "Data (dd/mm/aaaa)", LISTA: "Lista", MULTISSELECAO: "Várias opções separadas por ;", USUARIO: "Nome ou e-mail do usuário", CHECKBOX: "Sim / Não", MOEDA: "Valor em R$", URL: "Link (http...)", FORMULA: "Calculado" };

const dataBR = (iso) => iso.split("-").reverse().join("/");
const hojeIso = () => new Date().toISOString().slice(0, 10);

/** Campos que viram colunas: ativos em algum tipo, exceto fórmulas. */
const camposImportaveis = (db) => camposAtivos(db).filter((c) => c.tipo !== "FORMULA" && Object.values(c.tipos ?? {}).some((t) => t.ativo));

function exemploValor(c) {
  switch (c.tipo) {
    case "NUMERO": case "MOEDA": return 3;
    case "DATA": return dataBR(hojeIso());
    case "LISTA": return c.opcoes?.[0] ?? "";
    case "MULTISSELECAO": return c.opcoes?.[0] ?? "";
    case "CHECKBOX": return "Sim";
    case "URL": return "https://exemplo.com";
    case "USUARIO": return "";
    default: return "Exemplo";
  }
}

/** Gera a planilha modelo para o board (colunas = campos atuais, com linhas de exemplo e aba de instruções). */
export function modelo(db, u, boardId) {
  const board = obterBoard(db, boardId);
  const colunas = db.prepare("SELECT nome FROM colunas WHERE board_id=? ORDER BY ordem").all(boardId).map((c) => c.nome);
  const campos = camposImportaveis(db).filter((c) => board.vis[c.id]?.form !== false);
  const cab = ["ID", "Tipo *", "Título *", "Pai (ID)", "Status", "Responsáveis", "Descrição", ...campos.map((c) => (Object.values(c.tipos).some((t) => t.ativo && t.obrig) ? `${c.nome} *` : c.nome))];
  const st = colunas[0] ?? "";
  const linha = (id, tipo, titulo, pai, extra = {}) => {
    const r = [id, NOMES[tipo], titulo, pai, st, u.nome, extra.desc ?? "", ...campos.map((c) => {
      if (extra[c.id] !== undefined) return extra[c.id];
      return c.tipos?.[tipo]?.obrig ? exemploValor(c) : "";
    })];
    return r;
  };
  const exemplos = [
    linha(1, "EPIC", "Exemplo: Migração para o novo ERP", "", { desc: "Linhas de exemplo: apague-as antes de importar seus dados.", f_prio: "Alta", f_ini: dataBR(hojeIso()) }),
    linha(2, "FEATURE", "Exemplo: Migração de dados mestres", 1, { f_prio: "Alta" }),
    linha(3, "USER_STORY", "Exemplo: Carga de materiais", 2, { f_pts: 5, f_prio: "Média" }),
    linha(4, "TASK", "Exemplo: Mapear campos obrigatórios", 3, { f_pts: 2 }),
    linha(5, "BUG", "Exemplo: Unidade de medida divergente", 3),
  ];
  const vazias = Array.from({ length: 195 }, (_, k) => [k + 6]); // IDs 6 a 200 já numerados, prontos para preencher
  const instr = [["Campo", "Tipo de dado / valores aceitos", "Aplica-se a", "Obrigatório em"]];
  instr.push(["ID", "Número de identificação da linha (já vem de 1 a 200). Serve só para outras linhas apontarem para ela na coluna \"Pai (ID)\". Linhas que só têm o ID preenchido são ignoradas.", "todos", "—"]);
  instr.push(["Tipo *", "Escolha na lista suspensa: Initiative, Epic, Feature, User Story, Task ou Bug", "todos", "todos"]);
  instr.push(["Título *", "Texto até 200 caracteres", "todos", "todos"]);
  instr.push(["Pai (ID)", `Informe o número da coluna ID da linha do card pai (ex.: 3 = o card da linha com ID 3), em qualquer ordem. Para ligar a um card que já existe no sistema, digite o código dele (ex.: ${board.prefixo}-12). Epic não tem pai; Bug pode ficar sem pai.`, "Feature, User Story, Task, Bug", "—"]);
  instr.push(["Status", `Escolha na lista suspensa uma coluna do board: ${colunas.join(", ")}. Vazio = ${st}.`, "todos", "—"]);
  instr.push(["Responsáveis", "Nome ou e-mail dos usuários, separados por ;", "todos", "—"]);
  instr.push(["Descrição", "Texto livre", "todos", "—"]);
  for (const c of campos) {
    const ativos = Object.entries(c.tipos).filter(([, t]) => t.ativo).map(([k]) => NOMES[k]);
    const obrig = Object.entries(c.tipos).filter(([, t]) => t.ativo && t.obrig).map(([k]) => NOMES[k]);
    instr.push([c.nome, ROTULO_TIPO_DADO[c.tipo] + (c.opcoes ? `: ${c.opcoes.join(", ")}` : ""), ativos.join(", "), obrig.join(", ") || "—"]);
  }
  instr.push([], ["Dicas", "Cada linha vira um card. Não altere os nomes das colunas nem a aba Listas (ela alimenta as listas suspensas de Tipo, Status e campos do tipo Lista). Colunas que você não usar podem ficar vazias ou ser removidas. A importação valida tudo antes: se houver erro em alguma linha, nada é criado e a tela mostra o que corrigir."]);
  // aba "Listas" alimenta as listas suspensas: Tipo, Status do board e campos do tipo Lista
  const letra = (i) => { let t = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) t = String.fromCharCode(65 + ((i - 1) % 26)) + t; return t; };
  const listas = [{ titulo: "Tipo", valores: TIPOS.map((t) => NOMES[t]), colCards: "B" }, { titulo: "Status", valores: colunas, colCards: "E" }];
  campos.forEach((c, k) => { if (c.tipo === "LISTA" && c.opcoes?.length) listas.push({ titulo: c.nome, valores: c.opcoes, colCards: letra(7 + k) }); });
  const altura = Math.max(...listas.map((l) => l.valores.length));
  const linhasListas = [listas.map((l) => l.titulo), ...Array.from({ length: altura }, (_, r) => listas.map((l) => l.valores[r] ?? ""))];
  const validacoes = listas.map((l, k) => ({ sqref: `${l.colCards}2:${l.colCards}201`, formula: `Listas!$${letra(k)}$2:$${letra(k)}$${l.valores.length + 1}` }));
  return criarXlsx([
    { nome: "Cards", larguras: [8, 14, 38, 12, 16, 20, 30, ...campos.map(() => 18)], linhas: [cab, ...exemplos, ...vazias], validacoes },
    { nome: "Instruções", larguras: [24, 70, 34, 26], linhas: instr },
    { nome: "Listas", larguras: listas.map(() => 22), linhas: linhasListas },
  ]);
}

/* ===== Conversão de células ===== */
const serialParaIso = (n) => new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5).toISOString().slice(0, 10);
function paraData(cel) {
  if (cel.num) { const n = Number(cel.v); if (n > 0 && n < 80000) return serialParaIso(n); }
  const t = cel.v.trim();
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t), iso;
  if (m) iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  else if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(t))) iso = `${m[1]}-${m[2]}-${m[3]}`;
  const d = iso ? new Date(iso + "T00:00:00Z") : null;
  if (!d || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== iso) throw new Error("data inválida (use dd/mm/aaaa)");
  return iso;
}
function paraNumero(cel) {
  if (cel.num) return Number(cel.v);
  let t = cel.v.trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  t = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  const n = Number(t);
  if (t === "" || !Number.isFinite(n)) throw new Error("número inválido");
  return n;
}
const partir = (t) => t.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);

function converter(campo, cel, usuarios) {
  const t = cel.v.trim();
  switch (campo.tipo) {
    case "NUMERO": case "MOEDA": return paraNumero(cel);
    case "DATA": return paraData(cel);
    case "LISTA": {
      const o = campo.opcoes.find((x) => norm(x) === norm(t));
      if (!o) throw new Error(`"${t}" não está entre as opções (${campo.opcoes.join(", ")})`);
      return o;
    }
    case "MULTISSELECAO": return partir(t).map((p) => {
      const o = campo.opcoes.find((x) => norm(x) === norm(p));
      if (!o) throw new Error(`"${p}" não está entre as opções (${campo.opcoes.join(", ")})`);
      return o;
    });
    case "USUARIO": { const u = usuarios.find((x) => norm(x.nome) === norm(t) || x.email.toLowerCase() === t.toLowerCase()); if (!u) throw new Error(`usuário "${t}" não encontrado`); return u.id; }
    case "CHECKBOX": {
      if (/^(sim|s|true|verdadeiro|yes|y|x|1)$/i.test(t)) return true;
      if (/^(nao|não|n|false|falso|no|0)$/i.test(t)) return false;
      throw new Error('use "Sim" ou "Não"');
    }
    default: return t;
  }
}

/**
 * Lê a planilha e cria os cards. Tudo numa única transação: com `simular` (ou se houver qualquer erro)
 * nada é gravado. Retorna { ok, simulacao, total, avisos, erros:[{linha,mensagem}], linhas:[...] }.
 */
export function importar(db, u, boardId, buffer, { simular = false, novaBase: nomeNovaBase = "" } = {}) {
  exigirEdicao(u);
  const board = obterBoard(db, boardId);
  let linhas;
  try { linhas = lerPlanilha(buffer); } catch (e) { throw new ErroRegra(e.message); }
  const cabIdx = linhas.findIndex((l) => l.c.some((c) => c && c.v.trim()));
  if (cabIdx < 0) throw new ErroRegra("A planilha está vazia.");
  const campos = camposImportaveis(db);
  const colunasBoard = db.prepare("SELECT id,nome FROM colunas WHERE board_id=? ORDER BY ordem").all(boardId);
  const usuarios = db.prepare("SELECT id,nome,email FROM usuarios WHERE ativo=1").all();

  // mapeia cabeçalhos
  const mapa = [], avisos = [];
  const cab = linhas[cabIdx].c;
  const usados = new Set();
  for (let i = 0; i < cab.length; i++) {
    const rotulo = cab[i]?.v?.trim().replace(/\s*\*$/, "");
    if (!rotulo) continue;
    const k = norm(rotulo);
    if (IGNORADAS.has(k)) continue;
    const fixa = COLUNAS_FIXAS[k], campo = campos.find((c) => norm(c.nome) === k);
    const chave = fixa ?? campo?.id;
    if (!chave) { avisos.push(`Coluna "${rotulo}" não corresponde a nenhum campo e foi ignorada.`); continue; }
    if (usados.has(chave)) { avisos.push(`Coluna "${rotulo}" repetida: só a primeira foi usada.`); continue; }
    usados.add(chave);
    mapa.push({ i, chave, campo: fixa ? null : campo });
  }
  for (const f of ["tipo", "titulo"]) if (!usados.has(f)) throw new ErroRegra(`A planilha precisa ter a coluna "${f === "tipo" ? "Tipo" : "Título"}".`);
  const idxId = mapa.find((m) => m.chave === "id")?.i;
  // a coluna ID já vem numerada no modelo: linhas que só têm o ID são consideradas vazias
  const dados = linhas.slice(cabIdx + 1).filter((l) => l.c.some((c, i) => c && c.v.trim() && i !== idxId));
  if (!dados.length) throw new ErroRegra("Nenhuma linha de dados encontrada abaixo do cabeçalho.");
  if (dados.length > MAX_LINHAS) throw new ErroRegra(`A planilha tem ${dados.length} linhas; o máximo por importação é ${MAX_LINHAS}.`);

  const erros = [], criados = [], atualizados = [];
  let semMudanca = 0, novaBase = null;
  db.exec("BEGIN IMMEDIATE");
  try {
    const existentes = db.prepare("SELECT id,num,tipo,titulo,descricao,parent_id,coluna_id,valores FROM itens WHERE board_id=?").all(boardId).map((i) => ({ ...i, codigo: `${board.prefixo}-${i.num}`, valores: JSON.parse(i.valores || "{}"), resp: [] }));
    for (const r of db.prepare("SELECT r.item_id, r.usuario_id FROM responsaveis r JOIN itens i ON i.id=r.item_id WHERE i.board_id=?").all(boardId)) existentes.find((i) => i.id === r.item_id)?.resp.push(r.usuario_id);
    const porCodigo = new Map(existentes.map((i) => [i.codigo, i]));
    const codigoDe = new Map(existentes.map((i) => [i.id, i.codigo]));
    const porTitulo = new Map(), novosPorTitulo = new Map(); // linhas desta planilha têm preferência sobre cards já existentes
    const indexar = (m) => (i) => { const k = norm(i.titulo); m.set(k, [...(m.get(k) ?? []), i]); };
    existentes.forEach(indexar(porTitulo));

    // ID da linha -> linha (permite que o "Pai (ID)" aponte para qualquer linha, em qualquer ordem)
    const chaveId = (v) => (/^\d+(\.0+)?$/.test(String(v).trim()) ? String(Number(v)) : String(v).trim().toLowerCase());
    const porId = new Map();
    if (idxId !== undefined) for (const l of dados) {
      const c = l.c[idxId];
      if (!c || !c.v.trim()) continue;
      const k = chaveId(c.v);
      if (porId.has(k)) { l.dup = true; erros.push({ linha: l.n, mensagem: `ID ${k} repetido (já usado na linha ${porId.get(k).n}).` }); } else porId.set(k, l);
    }
    const memo = new Map(), emCurso = new Set();
    const processar = (l) => {
      if (memo.has(l)) return memo.get(l);
      if (emCurso.has(l)) { erros.push({ linha: l.n, mensagem: "Referência circular nos IDs: um card não pode ser pai de si mesmo, direta ou indiretamente." }); return null; }
      emCurso.add(l);
      const r = executar(l);
      emCurso.delete(l); memo.set(l, r);
      return r;
    };
    const codigosUsados = new Map();
    const resolverPai = (pc, tipo, falha) => {
      const ref = pc.num ? String(Number(pc.v)) : pc.v.trim();
      if (porId.has(chaveId(ref)) || /^\d+(\.0+)?$/.test(ref)) { // ID da planilha tem precedência sobre código/título
        const pr = porId.get(chaveId(ref));
        if (!pr) { falha(`Pai (ID ${chaveId(ref)}) não encontrado: não existe linha com esse ID na coluna ID.`); return undefined; }
        const rp = processar(pr);
        if (!rp) { falha(`O pai (ID ${chaveId(ref)}, linha ${pr.n}) tem erro; corrija-o primeiro.`); return undefined; }
        return rp.id;
      }
      if (/^[A-Za-z]+-\d+$/.test(ref)) {
        const id = porCodigo.get(ref.toUpperCase())?.id ?? null;
        if (!id) { falha(`Pai "${ref}" não encontrado neste board.`); return undefined; }
        return id;
      }
      const tipoCerto = (m) => { const c = m.get(norm(ref)) ?? []; const t = c.filter((x) => x.tipo === PAI[tipo]); return t.length ? t : c; };
      const lista = tipoCerto(novosPorTitulo).length ? tipoCerto(novosPorTitulo) : tipoCerto(porTitulo);
      if (!lista.length) { falha(`Pai "${ref}" não encontrado (use o código, ex.: ${board.prefixo}-1, ou o título exato).`); return undefined; }
      if (lista.length > 1) { falha(`Pai "${ref}" é ambíguo (há ${lista.length} cards com esse título). Use o código.`); return undefined; }
      return lista[0].id;
    };
    const fmtVal = (campo, v) => {
      if (v === undefined || v === null || v === "") return "—";
      if (campo.tipo === "DATA") return dataBR(String(v));
      if (campo.tipo === "USUARIO") return usuarios.find((x) => x.id === v)?.nome ?? String(v);
      if (Array.isArray(v)) return v.join("; ");
      if (typeof v === "boolean") return v ? "Sim" : "Não";
      return String(v);
    };
    const executar = (l) => {
      if (l.dup) return null;
      const cel = (chave) => { const m = mapa.find((x) => x.chave === chave); const c = m ? l.c[m.i] : undefined; return c && c.v.trim() !== "" ? c : null; };
      const falha = (msg) => erros.push({ linha: l.n, mensagem: msg });
      try {
        // linha com Código = atualiza o card existente; sem Código = cria um card novo
        const cc = cel("codigo");
        let existente = null;
        if (cc) {
          const cod = cc.v.trim().toUpperCase();
          existente = porCodigo.get(cod) ?? null;
          if (!existente) { falha(`Código "${cc.v.trim()}" não existe neste board.`); return null; }
          if (codigosUsados.has(cod)) { falha(`Código ${cod} repetido (já usado na linha ${codigosUsados.get(cod)}).`); return null; }
          codigosUsados.set(cod, l.n);
        }
        const tc = cel("tipo");
        const tipo = existente ? existente.tipo : tc ? TIPO_POR_NOME[norm(tc.v)] : null;
        if (existente && tc && TIPO_POR_NOME[norm(tc.v)] !== existente.tipo) { falha(`O tipo de ${existente.codigo} é ${NOMES[existente.tipo]} e não pode ser alterado pela planilha.`); return null; }
        if (!tipo) { falha(tc ? `Tipo "${tc.v.trim()}" inválido. Use: ${TIPOS.map((t) => NOMES[t]).join(", ")}.` : "Informe o tipo do card."); return null; }
        const titulo = cel("titulo")?.v.trim() ?? (existente ? existente.titulo : "");
        if (!titulo) { falha("Informe o título."); return null; }

        let parent = existente ? existente.parent_id : null;
        const pc = cel("pai");
        if (pc) {
          const ref = pc.num ? String(Number(pc.v)) : pc.v.trim();
          if (porId.has(chaveId(ref)) && porId.get(chaveId(ref)) === l) { falha("Uma linha não pode ser pai dela mesma."); return null; }
          const r = resolverPai(pc, tipo, falha);
          if (r === undefined) return null;
          parent = r;
        }

        const sc = cel("status");
        let col = existente ? existente.coluna_id : colunasBoard[0]?.id;
        if (sc) {
          const c = colunasBoard.find((x) => norm(x.nome) === norm(sc.v));
          if (!c) { falha(`Status "${sc.v.trim()}" não existe neste board (${colunasBoard.map((x) => x.nome).join(", ")}).`); return null; }
          col = c.id;
        }

        let resp = existente ? existente.resp : [];
        const rc = cel("resp");
        let respOk = true;
        if (rc) {
          resp = [];
          for (const nome of partir(rc.v)) {
            const us = usuarios.find((x) => norm(x.nome) === norm(nome) || x.email.toLowerCase() === nome.toLowerCase());
            if (!us) { falha(`Responsável "${nome}" não encontrado.`); respOk = false; break; }
            resp.push(us.id);
          }
        }
        if (!respOk) return null;

        const valores = {};
        let campoOk = true;
        for (const m of mapa) {
          if (!m.campo) continue;
          const c = l.c[m.i];
          if (!c || c.v.trim() === "") continue;
          if (!m.campo.tipos?.[tipo]?.ativo) { falha(`O campo "${m.campo.nome}" não se aplica a ${NOMES[tipo]}. Deixe a célula vazia.`); campoOk = false; break; }
          try { valores[m.campo.id] = converter(m.campo, c, usuarios); }
          catch (e) { falha(`Campo "${m.campo.nome}": ${e.message}.`); campoOk = false; break; }
        }
        if (!campoOk) return null;
        const desc = cel("desc")?.v.trim();

        if (existente) {
          const mud = [];
          if (titulo !== existente.titulo) mud.push({ campo: "Título", de: existente.titulo, para: titulo });
          if (desc !== undefined && desc !== existente.descricao) mud.push({ campo: "Descrição", de: existente.descricao ? "…" : "—", para: "…" });
          if (parent !== existente.parent_id) mud.push({ campo: "Pai", de: existente.parent_id ? codigoDe.get(existente.parent_id) ?? "—" : "—", para: parent ? codigoDe.get(parent) ?? "—" : "—" });
          if (col !== existente.coluna_id) mud.push({ campo: "Status", de: colunasBoard.find((x) => x.id === existente.coluna_id)?.nome, para: colunasBoard.find((x) => x.id === col)?.nome });
          if (rc && [...resp].sort().join() !== [...existente.resp].sort().join()) mud.push({ campo: "Responsáveis", de: existente.resp.map((x) => usuarios.find((y) => y.id === x)?.nome ?? "?").join("; ") || "—", para: resp.map((x) => usuarios.find((y) => y.id === x)?.nome).join("; ") || "—" });
          for (const [cid, v] of Object.entries(valores)) {
            const campo = campos.find((x) => x.id === cid), atual = existente.valores[cid];
            if (JSON.stringify(v) !== JSON.stringify(atual)) mud.push({ campo: campo.nome, de: fmtVal(campo, atual), para: fmtVal(campo, v) });
          }
          if (mud.length) {
            if (col !== existente.coluna_id) mudarColunaSemTransacao(db, u, existente.id, col);
            const d = { campos: valores };
            if (titulo !== existente.titulo) d.titulo = titulo;
            if (desc !== undefined) d.desc = desc;
            if (parent !== existente.parent_id) d.parent = parent;
            if (rc) d.resp = resp;
            if (Object.keys(valores).length === 0) delete d.campos;
            // só envia os campos que realmente mudaram, para o histórico do card registrar apenas o que foi alterado
            if (d.campos) d.campos = Object.fromEntries(Object.entries(valores).filter(([cid, v]) => JSON.stringify(v) !== JSON.stringify(existente.valores[cid])));
            if (d.campos && !Object.keys(d.campos).length) delete d.campos;
            if (d.resp && [...resp].sort().join() === [...existente.resp].sort().join()) delete d.resp;
            if (Object.keys(d).length) atualizarCardSemTransacao(db, u, existente.id, d);
            atualizados.push({ linha: l.n, codigo: existente.codigo, tipo, titulo, mudancas: mud });
          } else semMudanca++;
          return { id: existente.id, num: existente.num, tipo, titulo };
        }

        const id = criarCardSemTransacao(db, u, { boardId, tipo, titulo, parent, col, resp, campos: valores });
        if (desc) db.prepare("UPDATE itens SET descricao=?, atualizado=? WHERE id=?").run(desc.slice(0, 20000), agora(), id);
        const num = db.prepare("SELECT num FROM itens WHERE id=?").get(id).num;
        const novo = { id, num, tipo, titulo };
        porCodigo.set(`${board.prefixo}-${num}`, novo); codigoDe.set(id, `${board.prefixo}-${num}`); indexar(porTitulo)(novo); indexar(novosPorTitulo)(novo);
        criados.push({ linha: l.n, codigo: `${board.prefixo}-${num}`, tipo, titulo, pai: pc ? (pc.num ? String(Number(pc.v)) : pc.v.trim()) : "", status: colunasBoard.find((x) => x.id === col)?.nome });
        return novo;
      } catch (e) {
        if (e instanceof ErroRegra) { falha(e.message); return null; }
        throw e;
      }
    };
    for (const l of dados) processar(l);
    criados.sort((x, y) => x.linha - y.linha);
    erros.sort((x, y) => x.linha - y.linha);
    atualizados.sort((x, y) => x.linha - y.linha);
    if (simular || erros.length) db.exec("ROLLBACK");
    else {
      // a primeira carga do board vira a linha de base original; depois, só se o usuário pedir uma nova versão
      const primeira = garantirLinhaBase1(db, boardId, u.nome);
      if (primeira) novaBase = "Linha de base 1 (original)";
      else if (String(nomeNovaBase).trim()) { salvarLinhaBase(db, boardId, nomeNovaBase, u.nome); novaBase = String(nomeNovaBase).trim().slice(0, 80); }
      db.exec("COMMIT");
    }
  } catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; }
  return { ok: erros.length === 0, simulacao: simular || erros.length > 0, total: dados.length, avisos, erros, linhas: criados, atualizados, semMudanca, novaBase };
}

/**
 * Exporta os cards de um board (ou de um Initiative/Epic e tudo que está abaixo dele) no mesmo formato da importação,
 * com a coluna Código. Editar a planilha e importá-la de volta atualiza os cards pelo código.
 */
export function exportar(db, u, boardId, { epic = "" } = {}) {
  const board = obterBoard(db, boardId);
  const colunas = db.prepare("SELECT id,nome FROM colunas WHERE board_id=? ORDER BY ordem").all(boardId);
  const campos = camposImportaveis(db);
  const usuarios = db.prepare("SELECT id,nome FROM usuarios").all();
  const todos = db.prepare("SELECT * FROM itens WHERE board_id=?").all(boardId).map((i) => ({ ...i, valores: JSON.parse(i.valores || "{}"), resp: [] }));
  for (const r of db.prepare("SELECT r.item_id, r.usuario_id FROM responsaveis r JOIN itens i ON i.id=r.item_id WHERE i.board_id=?").all(boardId)) todos.find((i) => i.id === r.item_id)?.resp.push(r.usuario_id);
  const ord = (a, z) => TIPOS.indexOf(a.tipo) - TIPOS.indexOf(z.tipo) || a.num - z.num;
  const filhos = (id) => todos.filter((i) => i.parent_id === id).sort(ord);
  let raizes;
  if (epic) {
    const e = todos.find((i) => i.id === epic);
    if (!e) throw new ErroRegra("Initiative/Epic não encontrado neste board.", 404);
    raizes = [e];
  } else raizes = todos.filter((i) => !i.parent_id || !todos.some((p) => p.id === i.parent_id)).sort(ord);
  const lista = [];
  const desce = (it) => { lista.push(it); filhos(it.id).forEach(desce); };
  raizes.forEach(desce);
  const idLinha = new Map(lista.map((it, k) => [it.id, k + 1]));
  const codigo = (it) => `${board.prefixo}-${it.num}`;
  const base1 = db.prepare("SELECT dados FROM linhas_base WHERE board_id=? ORDER BY criada, rowid LIMIT 1").get(boardId);
  const base = base1 ? JSON.parse(base1.dados) : {};

  const valorCelula = (c, v) => {
    if (v === undefined || v === null || v === "") return "";
    if (c.tipo === "DATA") return dataBR(String(v));
    if (c.tipo === "USUARIO") return usuarios.find((x) => x.id === v)?.nome ?? "";
    if (Array.isArray(v)) return v.join("; ");
    if (typeof v === "boolean") return v ? "Sim" : "";
    if (typeof v === "number") return v;
    return String(v);
  };
  const cab = ["Código", "ID", "Tipo *", "Título *", "Pai (ID)", "Status", "Responsáveis", "Descrição", ...campos.map((c) => c.nome), "Início base", "Fim base"];
  const linhas = lista.map((it) => {
    const pai = it.parent_id ? todos.find((p) => p.id === it.parent_id) : null;
    return [
      codigo(it), idLinha.get(it.id), NOMES[it.tipo], it.titulo,
      pai ? (idLinha.get(pai.id) ?? codigo(pai)) : "",
      colunas.find((c) => c.id === it.coluna_id)?.nome ?? "",
      it.resp.map((r) => usuarios.find((x) => x.id === r)?.nome).filter(Boolean).join("; "), it.descricao,
      ...campos.map((c) => (c.tipos?.[it.tipo]?.ativo ? valorCelula(c, it.valores[c.id]) : "")),
      base[it.id]?.[0] ? dataBR(base[it.id][0]) : "", base[it.id]?.[1] ? dataBR(base[it.id][1]) : "",
    ];
  });
  const extras = Array.from({ length: 60 }, (_, k) => ["", lista.length + k + 1]); // linhas em branco já numeradas para acrescentar cards novos
  const total = linhas.length + extras.length;
  const letra = (i) => { let t = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) t = String.fromCharCode(65 + ((i - 1) % 26)) + t; return t; };
  const listas = [{ titulo: "Tipo", valores: TIPOS.map((t) => NOMES[t]), col: letra(2) }, { titulo: "Status", valores: colunas.map((c) => c.nome), col: letra(5) }];
  campos.forEach((c, k) => { if (c.tipo === "LISTA" && c.opcoes?.length) listas.push({ titulo: c.nome, valores: c.opcoes, col: letra(8 + k) }); });
  const altura = Math.max(...listas.map((l) => l.valores.length));
  const linhasListas = [listas.map((l) => l.titulo), ...Array.from({ length: altura }, (_, r) => listas.map((l) => l.valores[r] ?? ""))];
  const validacoes = listas.map((l, k) => ({ sqref: `${l.col}2:${l.col}${total + 1}`, formula: `Listas!$${letra(k)}$2:$${letra(k)}$${l.valores.length + 1}` }));
  const instr = [["Como usar", ""],
    ["Atualizar cards", "Altere as células que quiser (datas, status, responsáveis, título...) e importe a planilha de volta em Atualizar cronograma (menu Administração). Linhas com Código atualizam o card correspondente. Célula vazia = mantém o valor atual."],
    ["Cards novos", "Preencha uma linha sem Código (as últimas linhas já vêm numeradas na coluna ID). Informe o Tipo e o Título e, em Pai (ID), o ID da linha pai ou o código de um card existente."],
    ["Não altere", "A coluna Código, o Tipo de cards existentes e as colunas Início base e Fim base (são só informativas: mostram as datas da primeira linha de base). Não renomeie os cabeçalhos nem a aba Listas."],
    ["Datas", "dd/mm/aaaa. Data de entrega é preenchida sozinha quando o card entra numa coluna Concluído, mas pode ser editada aqui."],
    ["Linha de base", "A linha de base guarda as datas planejadas originais. Ao importar, marque \"Salvar como nova linha de base\" se o replanejamento foi aprovado; as datas originais continuam disponíveis para comparação."],
    ["Escopo desta planilha", epic ? `${codigo(todos.find((i) => i.id === epic))} e tudo que está abaixo dele` : `Board ${board.nome}`]];
  return criarXlsx([
    { nome: "Cards", larguras: [11, 6, 14, 42, 12, 16, 24, 30, ...campos.map(() => 18), 13, 13], linhas: [cab, ...linhas, ...extras], validacoes },
    { nome: "Instruções", larguras: [22, 100], linhas: instr },
    { nome: "Listas", larguras: listas.map(() => 22), linhas: linhasListas },
  ]);
}
