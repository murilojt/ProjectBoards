// Leitura e escrita mínima de arquivos .xlsx (ZIP + XML) usando só módulos nativos do Node.
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

const LIMITE_DESCOMPACTADO = 30 * 1024 * 1024; // proteção contra "zip bomb"

/* ===== ZIP ===== */
export function lerZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Arquivo inválido: não é um .xlsx (ZIP).");
  const total = buf.readUInt16LE(eocd + 10);
  let pos = buf.readUInt32LE(eocd + 16);
  const arquivos = new Map();
  let acumulado = 0;
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) throw new Error("Arquivo .xlsx corrompido.");
    const metodo = buf.readUInt16LE(pos + 10), comp = buf.readUInt32LE(pos + 20), tam = buf.readUInt32LE(pos + 24);
    const nomeLen = buf.readUInt16LE(pos + 28), extraLen = buf.readUInt16LE(pos + 30), comLen = buf.readUInt16LE(pos + 32), off = buf.readUInt32LE(pos + 42);
    const nome = buf.toString("utf8", pos + 46, pos + 46 + nomeLen);
    pos += 46 + nomeLen + extraLen + comLen;
    if (nome.endsWith("/")) continue;
    acumulado += tam;
    if (acumulado > LIMITE_DESCOMPACTADO) throw new Error("Arquivo .xlsx grande demais.");
    const ini = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const dados = buf.subarray(ini, ini + comp);
    arquivos.set(nome, metodo === 0 ? dados : metodo === 8 ? inflateRawSync(dados, { maxOutputLength: LIMITE_DESCOMPACTADO }) : null);
  }
  return arquivos;
}

export function criarZip(arquivos) {
  const partes = [], central = [];
  let off = 0;
  for (const [nome, conteudo] of arquivos) {
    const nomeB = Buffer.from(nome, "utf8"), dados = Buffer.from(conteudo, "utf8"), comp = deflateRawSync(dados), crc = crc32(dados);
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(0x0800, 6); loc.writeUInt16LE(8, 8);
    loc.writeUInt32LE(crc, 14); loc.writeUInt32LE(comp.length, 18); loc.writeUInt32LE(dados.length, 22); loc.writeUInt16LE(nomeB.length, 26);
    partes.push(loc, nomeB, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(dados.length, 24); c.writeUInt16LE(nomeB.length, 28); c.writeUInt32LE(off, 42);
    central.push(c, nomeB);
    off += 30 + nomeB.length + comp.length;
  }
  const cd = Buffer.concat(central), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.size, 8); fim.writeUInt16LE(arquivos.size, 10);
  fim.writeUInt32LE(cd.length, 12); fim.writeUInt32LE(off, 16);
  return Buffer.concat([...partes, cd, fim]);
}

/* ===== XML ===== */
const desescapar = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (_, e) => {
  if (e[0] === "#") return String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }[e.toLowerCase()];
});
const escapar = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const textos = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => desescapar(m[1])).join("");
const colunaIdx = (ref) => { let n = 0; for (const ch of /^[A-Z]+/i.exec(ref)[0].toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** Lê a primeira planilha. Retorna linhas: [{ n: número da linha no Excel, c: [{ v: string, num: boolean }|undefined] }] */
export function lerPlanilha(buf) {
  const arq = lerZip(buf);
  const txt = (nome) => (arq.get(nome) ? arq.get(nome).toString("utf8") : null);
  const wb = txt("xl/workbook.xml");
  if (!wb) throw new Error("Arquivo inválido: não é uma planilha do Excel (.xlsx).");
  let alvo = "xl/worksheets/sheet1.xml";
  const primeira = /<sheet\b[^>]*?r:id="([^"]+)"/.exec(wb);
  const rels = txt("xl/_rels/workbook.xml.rels");
  if (primeira && rels) {
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      if (new RegExp(`Id="${primeira[1]}"`).test(m[0])) { const t = /Target="([^"]+)"/.exec(m[0]); if (t) alvo = t[1].startsWith("/") ? t[1].slice(1) : "xl/" + t[1]; }
    }
  }
  const sheet = txt(alvo);
  if (!sheet) throw new Error("Não foi possível localizar a planilha dentro do arquivo.");
  const sst = txt("xl/sharedStrings.xml");
  const compartilhadas = sst ? [...sst.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1])) : [];
  const linhas = [];
  for (const rm of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rnum = /\br="(\d+)"/.exec(rm[1]);
    const celulas = [];
    for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+\d+)"/i.exec(cm[1]);
      if (!ref) continue;
      const tipo = /\bt="(\w+)"/.exec(cm[1])?.[1] ?? "n";
      const corpo = cm[2] ?? "";
      const v = /<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1];
      let valor;
      if (tipo === "s") valor = v != null ? compartilhadas[Number(v)] ?? "" : "";
      else if (tipo === "inlineStr") valor = textos(corpo);
      else if (tipo === "b") valor = v === "1" ? "TRUE" : "FALSE";
      else valor = v != null ? desescapar(v) : "";
      celulas[colunaIdx(ref[1])] = { v: valor, num: tipo === "n" && valor !== "" };
    }
    linhas.push({ n: rnum ? Number(rnum[1]) : linhas.length + 1, c: celulas });
  }
  return linhas;
}

/** Gera um .xlsx. planilhas: [{ nome, larguras:[n], linhas: [[valor...]], validacoes?: [{ sqref, formula }] }]; a 1ª linha de cada planilha é o cabeçalho (negrito). */
export function criarXlsx(planilhas) {
  const letra = (i) => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
  const arq = new Map();
  arq.set("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${planilhas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  arq.set("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  arq.set("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${planilhas.map((p, i) => `<sheet name="${escapar(p.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`);
  arq.set("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${planilhas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${planilhas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  arq.set("xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  planilhas.forEach((p, i) => {
    const linhas = p.linhas.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => {
      if (v == null || v === "") return "";
      const ref = letra(c) + (r + 1), estilo = r === 0 ? ' s="1"' : "";
      return typeof v === "number" ? `<c r="${ref}"${estilo}><v>${v}</v></c>` : `<c r="${ref}"${estilo} t="inlineStr"><is><t xml:space="preserve">${escapar(v)}</t></is></c>`;
    }).join("")}</row>`).join("");
    // listas suspensas: [{ sqref: "B2:B201", formula: "Listas!$A$2:$A$6" }]
    const validacoes = p.validacoes?.length ? `<dataValidations count="${p.validacoes.length}">${p.validacoes.map((v) => `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="Valor inválido" error="Escolha um valor da lista." sqref="${v.sqref}"><formula1>${escapar(v.formula)}</formula1></dataValidation>`).join("")}</dataValidations>` : "";
    const cols = p.larguras ? `<cols>${p.larguras.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
    arq.set(`xl/worksheets/sheet${i + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${linhas}</sheetData>${validacoes}</worksheet>`);
  });
  return criarZip(arq);
}
