/**
 * Avaliador de fórmulas sem eval. Sintaxe:
 *   [Nome do campo]  "texto"  123  HOJE()  + - * /  < > <= >= = != <>  E  OU  NAO  ( )
 * Ex.: [Data de entrega] < HOJE() E [Status] != "Concluído"
 */
type Tok = { t: "num" | "str" | "ref" | "id" | "op" | "("  | ")"; v: string };
export type Valor = string | number | boolean | null;

export class FormulaError extends Error {}

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (c === "[") { const j = src.indexOf("]", i); if (j < 0) throw new FormulaError("Colchete não fechado."); out.push({ t: "ref", v: src.slice(i + 1, j) }); i = j + 1; continue; }
    if (c === '"') { const j = src.indexOf('"', i + 1); if (j < 0) throw new FormulaError("Aspas não fechadas."); out.push({ t: "str", v: src.slice(i + 1, j) }); i = j + 1; continue; }
    if (/[0-9]/.test(c)) { const m = /^[0-9]+(\.[0-9]+)?/.exec(src.slice(i))!; out.push({ t: "num", v: m[0] }); i += m[0].length; continue; }
    if (/[A-Za-zÀ-ú_]/.test(c)) { const m = /^[A-Za-zÀ-ú_]+/.exec(src.slice(i))!; out.push({ t: "id", v: m[0].toUpperCase() }); i += m[0].length; continue; }
    if (c === "(" || c === ")") { out.push({ t: c, v: c }); i++; continue; }
    const dois = src.slice(i, i + 2);
    if (["<=", ">=", "!=", "<>"].includes(dois)) { out.push({ t: "op", v: dois }); i += 2; continue; }
    if ("<>=+-*/".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    throw new FormulaError(`Caractere inesperado: ${c}`);
  }
  return out;
}

export function avaliarFormula(src: string, resolver: (campo: string) => Valor, hoje = new Date().toISOString().slice(0, 10)): Valor {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p];
  const eat = () => toks[p++]!;
  const ehId = (v: string) => peek()?.t === "id" && peek()!.v === v;

  const ou = (): Valor => { let l = e(); while (ehId("OU")) { eat(); const r = e(); l = Boolean(l) || Boolean(r); } return l; };
  const e = (): Valor => { let l = nao(); while (ehId("E")) { eat(); const r = nao(); l = Boolean(l) && Boolean(r); } return l; };
  const nao = (): Valor => { if (ehId("NAO")) { eat(); return !nao(); } return cmp(); };
  const cmp = (): Valor => {
    const l = soma();
    const op = peek();
    if (op?.t === "op" && ["<", ">", "<=", ">=", "=", "!=", "<>"].includes(op.v)) {
      eat();
      const r = soma();
      if (op.v === "=") return l === r;
      if (op.v === "!=" || op.v === "<>") return l !== r;
      if (l === null || r === null || l === "" || r === "") return false;
      switch (op.v) { case "<": return l < r; case ">": return l > r; case "<=": return l <= r; default: return l >= r; }
    }
    return l;
  };
  const soma = (): Valor => {
    let l = termo();
    while (peek()?.t === "op" && (peek()!.v === "+" || peek()!.v === "-")) {
      const o = eat().v; const r = termo();
      if (o === "+" && (typeof l === "string" || typeof r === "string")) l = `${l ?? ""}${r ?? ""}`;
      else l = o === "+" ? Number(l ?? 0) + Number(r ?? 0) : Number(l ?? 0) - Number(r ?? 0);
    }
    return l;
  };
  const termo = (): Valor => {
    let l = atomo();
    while (peek()?.t === "op" && (peek()!.v === "*" || peek()!.v === "/")) {
      const o = eat().v; const r = atomo();
      l = o === "*" ? Number(l ?? 0) * Number(r ?? 0) : Number(r) === 0 ? null : Number(l ?? 0) / Number(r);
    }
    return l;
  };
  const atomo = (): Valor => {
    const t = eat();
    if (!t) throw new FormulaError("Expressão incompleta.");
    if (t.t === "num") return Number(t.v);
    if (t.t === "str") return t.v;
    if (t.t === "ref") return resolver(t.v);
    if (t.t === "(") { const v = ou(); if (eat()?.t !== ")") throw new FormulaError("Parêntese não fechado."); return v; }
    if (t.t === "id" && t.v === "HOJE") { if (eat()?.t !== "(" || eat()?.t !== ")") throw new FormulaError("Use HOJE()."); return hoje; }
    if (t.t === "id" && (t.v === "VERDADEIRO" || t.v === "FALSO")) return t.v === "VERDADEIRO";
    throw new FormulaError(`Termo inesperado: ${t.v}`);
  };
  const v = ou();
  if (p < toks.length) throw new FormulaError("Expressão inválida.");
  return v;
}

export function validarFormula(src: string): string | null {
  try { avaliarFormula(src, () => null); return null; } catch (e) { return e instanceof FormulaError ? e.message : "Fórmula inválida."; }
}
