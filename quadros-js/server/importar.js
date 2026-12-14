// Importação de cards a partir de uma planilha Excel (.xlsx): 1 linha = 1 card, 1 coluna = 1 campo.
import { agora } from "./db.js";
import { ErroRegra, NOMES, PAI, TIPOS, exigirEdicao } from "./dominio.js";
import { camposAtivos, criarCardSemTransacao, obterBoard } from "./servico.js";
import { criarXlsx, lerPlanilha } from "./xlsx.js";

const MAX_LINHAS = 2000;
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const TIPO_POR_NOME = { initiative: "INITIATIVE", iniciativa: "INITIATIVE", epic: "EPIC", feature: "FEATURE", userstory: "USER_STORY", us: "USER_STORY", historia: "USER_STORY", historiadeusuario: "USER_STORY", task: "TASK", tarefa: "TASK", bug: "BUG" };
const COLUNAS_FIXAS = { id: "id", paiid: "pai", idpai: "pai", tipo: "tipo", titulo: "titulo", pai: "pai", status: "status", responsaveis: "resp", responsavel: "resp", descricao: "desc" };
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
export function importar(db, u, boardId, buffer, { simular = false } = {}) {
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

  const erros = [], criados = [];
  db.exec("BEGIN IMMEDIATE");
  try {
    const existentes = db.prepare("SELECT id,num,tipo,titulo FROM itens WHERE board_id=?").all(boardId);
    const porCodigo = new Map(existentes.map((i) => [`${board.prefixo}-${i.num}`, i]));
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
    const executar = (l) => {
      if (l.dup) return null;
      const cel = (chave) => { const m = mapa.find((x) => x.chave === chave); const c = m ? l.c[m.i] : undefined; return c && c.v.trim() !== "" ? c : null; };
      const falha = (msg) => erros.push({ linha: l.n, mensagem: msg });
      try {
        const tc = cel("tipo");
        const tipo = tc ? TIPO_POR_NOME[norm(tc.v)] : null;
        if (!tipo) { falha(tc ? `Tipo "${tc.v.trim()}" inválido. Use: ${TIPOS.map((t) => NOMES[t]).join(", ")}.` : "Informe o tipo do card."); return null; }
        const titulo = cel("titulo")?.v.trim();
        if (!titulo) { falha("Informe o título."); return null; }

        let parent = null;
        const pc = cel("pai");
        if (pc) {
          const ref = pc.num ? String(Number(pc.v)) : pc.v.trim();
          if (porId.has(chaveId(ref)) || /^\d+(\.0+)?$/.test(ref)) { // ID da planilha tem precedência sobre código/título
            const pr = porId.get(chaveId(ref));
            if (!pr) { falha(`Pai (ID ${chaveId(ref)}) não encontrado: não existe linha com esse ID na coluna ID.`); return null; }
            if (pr === l) { falha("Uma linha não pode ser pai dela mesma."); return null; }
            const rp = processar(pr);
            if (!rp) { falha(`O pai (ID ${chaveId(ref)}, linha ${pr.n}) tem erro; corrija-o primeiro.`); return null; }
            parent = rp.id;
          } else if (/^[A-Za-z]+-\d+$/.test(ref)) {
            parent = porCodigo.get(ref.toUpperCase())?.id ?? null;
            if (!parent) { falha(`Pai "${ref}" não encontrado neste board.`); return null; }
          } else {
            const tipoCerto = (m) => { const c = m.get(norm(ref)) ?? []; const t = c.filter((x) => x.tipo === PAI[tipo]); return t.length ? t : c; };
            const lista = tipoCerto(novosPorTitulo).length ? tipoCerto(novosPorTitulo) : tipoCerto(porTitulo);
            if (!lista.length) { falha(`Pai "${ref}" não encontrado (use o código, ex.: ${board.prefixo}-1, ou o título exato).`); return null; }
            if (lista.length > 1) { falha(`Pai "${ref}" é ambíguo (há ${lista.length} cards com esse título). Use o código.`); return null; }
            parent = lista[0].id;
          }
        }

        const sc = cel("status");
        let col = colunasBoard[0]?.id;
        if (sc) {
          const c = colunasBoard.find((x) => norm(x.nome) === norm(sc.v));
          if (!c) { falha(`Status "${sc.v.trim()}" não existe neste board (${colunasBoard.map((x) => x.nome).join(", ")}).`); return null; }
          col = c.id;
        }

        const resp = [];
        const rc = cel("resp");
        let respOk = true;
        if (rc) for (const nome of partir(rc.v)) {
          const us = usuarios.find((x) => norm(x.nome) === norm(nome) || x.email.toLowerCase() === nome.toLowerCase());
          if (!us) { falha(`Responsável "${nome}" não encontrado.`); respOk = false; break; }
          resp.push(us.id);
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

        const id = criarCardSemTransacao(db, u, { boardId, tipo, titulo, parent, col, resp, campos: valores });
        const desc = cel("desc")?.v.trim();
        if (desc) db.prepare("UPDATE itens SET descricao=?, atualizado=? WHERE id=?").run(desc.slice(0, 20000), agora(), id);
        const num = db.prepare("SELECT num FROM itens WHERE id=?").get(id).num;
        const novo = { id, num, tipo, titulo };
        porCodigo.set(`${board.prefixo}-${num}`, novo); indexar(porTitulo)(novo); indexar(novosPorTitulo)(novo);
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
    if (simular || erros.length) db.exec("ROLLBACK"); else db.exec("COMMIT");
  } catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; }
  return { ok: erros.length === 0, simulacao: simular || erros.length > 0, total: dados.length, avisos, erros, linhas: criados };
}
