// Importação de cards a partir de uma planilha Excel (.xlsx): 1 linha = 1 card, 1 coluna = 1 campo.
import { agora } from "./db.js";
import { ErroRegra, NOMES, PAI, TIPOS, exigirEdicao } from "./dominio.js";
import { camposAtivos, criarCardSemTransacao, obterBoard } from "./servico.js";
import { criarXlsx, lerPlanilha } from "./xlsx.js";

const MAX_LINHAS = 2000;
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const TIPO_POR_NOME = { epic: "EPIC", feature: "FEATURE", userstory: "USER_STORY", us: "USER_STORY", historia: "USER_STORY", historiadeusuario: "USER_STORY", task: "TASK", tarefa: "TASK", bug: "BUG" };
const COLUNAS_FIXAS = { tipo: "tipo", titulo: "titulo", pai: "pai", status: "status", responsaveis: "resp", responsavel: "resp", descricao: "desc" };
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
  const cab = ["Tipo *", "Título *", "Pai", "Status", "Responsáveis", "Descrição", ...campos.map((c) => (Object.values(c.tipos).some((t) => t.ativo && t.obrig) ? `${c.nome} *` : c.nome))];
  const st = colunas[0] ?? "";
  const linha = (tipo, titulo, pai, extra = {}) => {
    const r = [NOMES[tipo], titulo, pai, st, u.nome, extra.desc ?? "", ...campos.map((c) => {
      if (extra[c.id] !== undefined) return extra[c.id];
      return c.tipos?.[tipo]?.obrig ? exemploValor(c) : "";
    })];
    return r;
  };
  const exemplos = [
    linha("EPIC", "Exemplo: Migração para o novo ERP", "", { desc: "Linhas de exemplo: apague-as antes de importar seus dados.", f_prio: "Alta", f_ini: dataBR(hojeIso()) }),
    linha("FEATURE", "Exemplo: Migração de dados mestres", "Exemplo: Migração para o novo ERP", { f_prio: "Alta" }),
    linha("USER_STORY", "Exemplo: Carga de materiais", "Exemplo: Migração de dados mestres", { f_pts: 5, f_prio: "Média" }),
    linha("TASK", "Exemplo: Mapear campos obrigatórios", "Exemplo: Carga de materiais", { f_pts: 2 }),
    linha("BUG", "Exemplo: Unidade de medida divergente", "Exemplo: Carga de materiais"),
  ];
  const instr = [["Campo", "Tipo de dado / valores aceitos", "Aplica-se a", "Obrigatório em"]];
  instr.push(["Tipo *", `Epic, Feature, User Story, Task ou Bug`, "todos", "todos"]);
  instr.push(["Título *", "Texto até 200 caracteres", "todos", "todos"]);
  instr.push(["Pai", `Código de um card existente (ex.: ${board.prefixo}-1) ou o título de um card existente/de uma linha anterior desta planilha. Epic não tem pai; Bug pode ficar sem pai.`, "Feature, User Story, Task, Bug", "—"]);
  instr.push(["Status", `Coluna do board: ${colunas.join(", ")}. Vazio = ${st}.`, "todos", "—"]);
  instr.push(["Responsáveis", "Nome ou e-mail dos usuários, separados por ;", "todos", "—"]);
  instr.push(["Descrição", "Texto livre", "todos", "—"]);
  for (const c of campos) {
    const ativos = Object.entries(c.tipos).filter(([, t]) => t.ativo).map(([k]) => NOMES[k]);
    const obrig = Object.entries(c.tipos).filter(([, t]) => t.ativo && t.obrig).map(([k]) => NOMES[k]);
    instr.push([c.nome, ROTULO_TIPO_DADO[c.tipo] + (c.opcoes ? `: ${c.opcoes.join(", ")}` : ""), ativos.join(", "), obrig.join(", ") || "—"]);
  }
  instr.push([], ["Dicas", "Cada linha vira um card. Não altere os nomes das colunas. Colunas que você não usar podem ficar vazias ou ser removidas. A importação valida tudo antes: se houver erro em alguma linha, nada é criado e a tela mostra o que corrigir."]);
  return criarXlsx([
    { nome: "Cards", larguras: [14, 38, 34, 16, 20, 30, ...campos.map(() => 18)], linhas: [cab, ...exemplos] },
    { nome: "Instruções", larguras: [24, 70, 34, 26], linhas: instr },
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
  const dados = linhas.slice(cabIdx + 1).filter((l) => l.c.some((c) => c && c.v.trim()));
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

    for (const l of dados) {
      const cel = (chave) => { const m = mapa.find((x) => x.chave === chave); const c = m ? l.c[m.i] : undefined; return c && c.v.trim() !== "" ? c : null; };
      const falha = (msg) => erros.push({ linha: l.n, mensagem: msg });
      try {
        const tc = cel("tipo");
        const tipo = tc ? TIPO_POR_NOME[norm(tc.v)] : null;
        if (!tipo) { falha(tc ? `Tipo "${tc.v.trim()}" inválido. Use: ${TIPOS.map((t) => NOMES[t]).join(", ")}.` : "Informe o tipo do card."); continue; }
        const titulo = cel("titulo")?.v.trim();
        if (!titulo) { falha("Informe o título."); continue; }

        let parent = null;
        const pc = cel("pai");
        if (pc) {
          const ref = pc.v.trim();
          if (/^[A-Za-z]+-\d+$/.test(ref)) {
            parent = porCodigo.get(ref.toUpperCase())?.id ?? null;
            if (!parent) { falha(`Pai "${ref}" não encontrado neste board.`); continue; }
          } else {
            const tipoCerto = (m) => { const c = m.get(norm(ref)) ?? []; const t = c.filter((x) => x.tipo === PAI[tipo]); return t.length ? t : c; };
            const lista = tipoCerto(novosPorTitulo).length ? tipoCerto(novosPorTitulo) : tipoCerto(porTitulo);
            if (!lista.length) { falha(`Pai "${ref}" não encontrado (use o código, ex.: ${board.prefixo}-1, ou o título exato).`); continue; }
            if (lista.length > 1) { falha(`Pai "${ref}" é ambíguo (há ${lista.length} cards com esse título). Use o código.`); continue; }
            parent = lista[0].id;
          }
        }

        const sc = cel("status");
        let col = colunasBoard[0]?.id;
        if (sc) {
          const c = colunasBoard.find((x) => norm(x.nome) === norm(sc.v));
          if (!c) { falha(`Status "${sc.v.trim()}" não existe neste board (${colunasBoard.map((x) => x.nome).join(", ")}).`); continue; }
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
        if (!respOk) continue;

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
        if (!campoOk) continue;

        const id = criarCardSemTransacao(db, u, { boardId, tipo, titulo, parent, col, resp, campos: valores });
        const desc = cel("desc")?.v.trim();
        if (desc) db.prepare("UPDATE itens SET descricao=?, atualizado=? WHERE id=?").run(desc.slice(0, 20000), agora(), id);
        const num = db.prepare("SELECT num FROM itens WHERE id=?").get(id).num;
        const novo = { id, num, tipo, titulo };
        porCodigo.set(`${board.prefixo}-${num}`, novo); indexar(porTitulo)(novo); indexar(novosPorTitulo)(novo);
        criados.push({ linha: l.n, codigo: `${board.prefixo}-${num}`, tipo, titulo, pai: pc?.v.trim() ?? "", status: colunasBoard.find((x) => x.id === col)?.nome });
      } catch (e) {
        if (e instanceof ErroRegra) falha(e.message); else throw e;
      }
    }
    if (simular || erros.length) db.exec("ROLLBACK"); else db.exec("COMMIT");
  } catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; }
  return { ok: erros.length === 0, simulacao: simular || erros.length > 0, total: dados.length, avisos, erros, linhas: criados };
}
