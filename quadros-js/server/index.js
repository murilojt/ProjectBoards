import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, extname, join, normalize, sep } from "node:path";
import { abrirBanco, agora, confereSenha, semear } from "./db.js";
import { ErroRegra } from "./dominio.js";
import * as sv from "./servico.js";
import { exportar, importar, modelo } from "./importar.js";

const PUBLICO = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const TIPOS_MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".png": "image/png" };
const SESSAO_MS = 7 * 24 * 3600 * 1000;
const sha = (s) => createHash("sha256").update(s).digest("hex");

function lerCookie(req, nome) {
  for (const p of (req.headers.cookie ?? "").split(";")) { const [k, ...v] = p.trim().split("="); if (k === nome) return decodeURIComponent(v.join("=")); }
  return null;
}

export function criarServidor(db, { producao = false, semLogin = false } = {}) {
  const falhas = new Map(); // limite de tentativas de login por IP
  const cabecalhos = {
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  };
  const responder = (res, status, corpo, extra = {}) => {
    const json = typeof corpo === "object" && !Buffer.isBuffer(corpo);
    res.writeHead(status, { ...cabecalhos, "Content-Type": json ? "application/json; charset=utf-8" : "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra });
    res.end(json ? JSON.stringify(corpo) : corpo);
  };

  function usuarioDaSessao(req) {
    if (semLogin) return db.prepare("SELECT * FROM usuarios WHERE papel='ADMIN' AND ativo=1 ORDER BY criado, rowid LIMIT 1").get() ?? null;
    const t = lerCookie(req, "sid");
    if (!t) return null;
    const r = db.prepare("SELECT u.* FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=? AND s.expira>? AND u.ativo=1").get(sha(t), agora());
    return r ?? null;
  }
  function lerCorpo(req) {
    return new Promise((ok, falha) => {
      let tam = 0; const partes = [];
      req.on("data", (c) => { tam += c.length; if (tam > 1_000_000) { falha(new ErroRegra("Requisição grande demais.", 413)); req.destroy(); } else partes.push(c); });
      req.on("end", () => { try { ok(partes.length ? JSON.parse(Buffer.concat(partes).toString("utf8")) : {}); } catch { falha(new ErroRegra("JSON inválido.")); } });
      req.on("error", falha);
    });
  }

  function lerBinario(req, max = 5_000_000) {
    return new Promise((ok, falha) => {
      let tam = 0; const partes = [];
      req.on("data", (c) => { tam += c.length; if (tam > max) { falha(new ErroRegra("Arquivo grande demais (máximo 5 MB).", 413)); req.destroy(); } else partes.push(c); });
      req.on("end", () => ok(Buffer.concat(partes)));
      req.on("error", falha);
    });
  }

  /** [método, regex, fn(u, corpo, params, url) => retorno]; toda rota autenticada devolve o estado atualizado. */
  const rotas = [
    ["POST", /^\/api\/cards$/, (u, b) => ({ id: sv.criarCard(db, u, b) })],
    ["PATCH", /^\/api\/cards\/([\w-]+)$/, (u, b, [id]) => sv.atualizarCard(db, u, id, b)],
    ["POST", /^\/api\/cards\/([\w-]+)\/mover$/, (u, b, [id]) => sv.moverCard(db, u, id, b)],
    ["DELETE", /^\/api\/cards\/([\w-]+)$/, (u, b, [id], url) => sv.excluirCard(db, u, id, url.searchParams.get("modo"))],
    ["POST", /^\/api\/cards\/([\w-]+)\/comentarios$/, (u, b, [id]) => sv.comentar(db, u, id, b.texto)],
    ["POST", /^\/api\/boards$/, (u, b) => ({ id: sv.criarBoard(db, u, b) })],
    ["POST", /^\/api\/boards\/([\w-]+)\/colunas$/, (u, b, [id]) => sv.adicionarColuna(db, u, id)],
    ["PATCH", /^\/api\/colunas\/([\w-]+)$/, (u, b, [id]) => sv.atualizarColuna(db, u, id, b)],
    ["PATCH", /^\/api\/boards\/([\w-]+)\/visibilidade$/, (u, b, [id]) => sv.visibilidadeCampo(db, u, id, b)],
    ["POST", /^\/api\/campos$/, (u, b) => sv.criarCampo(db, u, b)],
    ["PATCH", /^\/api\/campos\/([\w-]+)\/celula$/, (u, b, [id]) => sv.celulaCampo(db, u, id, b)],
    ["DELETE", /^\/api\/campos\/([\w-]+)$/, (u, b, [id]) => sv.excluirCampo(db, u, id)],
    ["POST", /^\/api\/usuarios$/, (u, b) => sv.criarUsuario(db, u, b)],
    ["PATCH", /^\/api\/usuarios\/([\w-]+)$/, (u, b, [id]) => sv.atualizarUsuario(db, u, id, b)],
    ["POST", /^\/api\/boards\/([\w-]+)\/linhas-base$/, (u, b, [id]) => sv.criarLinhaBase(db, u, id, b.nome)],
    ["DELETE", /^\/api\/linhas-base\/([\w-]+)$/, (u, b, [id]) => sv.excluirLinhaBase(db, u, id)],
    ["PUT", /^\/api\/prefs$/, (u, b) => sv.salvarPrefs(db, u, b)],
    ["GET", /^\/api\/estado$/, () => ({})],
  ];

  async function api(req, res, url) {
    if (req.method === "POST" && url.pathname === "/api/entrar") {
      const ip = req.socket.remoteAddress ?? "?";
      const f = falhas.get(ip);
      if (f && f.n >= 8 && f.ate > agora()) throw new ErroRegra("Muitas tentativas. Aguarde alguns minutos.", 429);
      const b = await lerCorpo(req);
      const u = db.prepare("SELECT * FROM usuarios WHERE email=? AND ativo=1").get(String(b.email ?? "").trim());
      if (!u || !confereSenha(String(b.senha ?? ""), u.senha_hash)) {
        falhas.set(ip, { n: (f && f.ate > agora() ? f.n : 0) + 1, ate: agora() + 10 * 60_000 });
        throw new ErroRegra("E-mail ou senha incorretos.", 401);
      }
      falhas.delete(ip);
      const token = randomBytes(32).toString("hex");
      db.prepare("INSERT INTO sessoes (token,usuario_id,expira) VALUES (?,?,?)").run(sha(token), u.id, agora() + SESSAO_MS);
      return responder(res, 200, { ok: true }, { "Set-Cookie": `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSAO_MS / 1000}${producao ? "; Secure" : ""}` });
    }
    const u = usuarioDaSessao(req);
    if (!u) throw new ErroRegra("Sessão expirada. Entre novamente.", 401);
    if (req.method === "POST" && url.pathname === "/api/sair") {
      db.prepare("DELETE FROM sessoes WHERE token=?").run(sha(lerCookie(req, "sid")));
      return responder(res, 200, { ok: true }, { "Set-Cookie": "sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" });
    }
    if (req.method === "GET" && url.pathname === "/api/modelo-importacao") {
      const arquivo = modelo(db, u, url.searchParams.get("boardId") ?? "");
      return responder(res, 200, arquivo, { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="modelo-importacao-cards.xlsx"' });
    }
    if (req.method === "GET" && url.pathname === "/api/exportar") {
      const boardId = url.searchParams.get("boardId") ?? "", epic = url.searchParams.get("epic") ?? "";
      const b = sv.obterBoard(db, boardId), e = epic ? db.prepare("SELECT num FROM itens WHERE id=? AND board_id=?").get(epic, boardId) : null;
      const nome = `cards-${b.prefixo}${e ? `-${b.prefixo}-${e.num}` : ""}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      return responder(res, 200, exportar(db, u, boardId, { epic }), { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nome}"` });
    }
    if (req.method === "POST" && url.pathname === "/api/importar") {
      // envio binário: o cabeçalho X-Requested-With impede envio por formulário de outro site (CSRF)
      if (req.headers["x-requested-with"] !== "quadros") throw new ErroRegra("Requisição não permitida.", 403);
      const simular = url.searchParams.get("simular") === "1";
      const r = importar(db, u, url.searchParams.get("boardId") ?? "", await lerBinario(req), { simular, novaBase: url.searchParams.get("novaBase") ?? "" });
      return responder(res, 200, { ...r, ...(r.simulacao ? {} : { estado: estado(u.id) }) });
    }
    for (const [metodo, re, fn] of rotas) {
      const m = re.exec(url.pathname);
      if (req.method !== metodo || !m) continue;
      let corpo = {};
      if (metodo !== "GET" && metodo !== "DELETE") {
        if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) throw new ErroRegra("Content-Type deve ser application/json.", 415);
        corpo = await lerCorpo(req);
      }
      const extra = fn(u, corpo, m.slice(1), url) ?? {};
      return responder(res, 200, { ...extra, estado: estado(u.id) });
    }
    throw new ErroRegra("Rota não encontrada.", 404);
  }
  // usuário recarregado do banco para refletir mudanças de perfil na mesma requisição
  const estado = (id) => {
    const e = sv.estado(db, db.prepare("SELECT * FROM usuarios WHERE id=?").get(id));
    e.eu.semLogin = semLogin;
    return e;
  };

  async function estatico(req, res, url) {
    if (semLogin && url.pathname === "/entrar.html") { res.writeHead(302, { Location: "/" }); return res.end(); }
    let caminho = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    if (caminho === "/index.html" && !usuarioDaSessao(req)) { res.writeHead(302, { Location: "/entrar.html" }); return res.end(); }
    const arq = normalize(join(PUBLICO, caminho));
    if (!arq.startsWith(PUBLICO + sep)) return responder(res, 403, "Proibido");
    try {
      const dados = await readFile(arq);
      responder(res, 200, dados, { "Content-Type": TIPOS_MIME[extname(arq)] ?? "application/octet-stream" });
    } catch { responder(res, 404, "Não encontrado"); }
  }

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname.startsWith("/api/")) return await api(req, res, url);
      if (req.method !== "GET" && req.method !== "HEAD") return responder(res, 405, "Método não permitido");
      await estatico(req, res, url);
    } catch (e) {
      if (e instanceof ErroRegra) return responder(res, e.status, { erro: e.message });
      if (e?.code === "ERR_SQLITE_ERROR" || /SQLITE|constraint/i.test(String(e?.message))) console.error("Erro de banco:", e.message);
      else console.error(e);
      responder(res, 500, { erro: "Erro interno do servidor." });
    }
  });
}

// Execução direta: npm start
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arquivo = process.env.DB_FILE ?? join(dirname(fileURLToPath(import.meta.url)), "..", "dados", "quadros.db");
  const db = abrirBanco(arquivo);
  semear(db, { email: process.env.ADMIN_EMAIL ?? "admin@exemplo.com", senha: process.env.ADMIN_SENHA ?? "troque-esta-senha", nome: process.env.ADMIN_NOME ?? "Administrador" });
  db.prepare("DELETE FROM sessoes WHERE expira<?").run(agora());
  const porta = Number(process.env.PORT ?? 3000);
  criarServidor(db, { producao: process.env.NODE_ENV === "production", semLogin: process.env.AUTENTICACAO !== "ligada" }).listen(porta, () => console.log(`Quadros em http://localhost:${porta}  (banco: ${arquivo})`));
}
