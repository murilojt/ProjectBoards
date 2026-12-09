"use strict";
/* ===== Capacity da equipe =====
   Regra: cada card com Data de início e Data fim vale (dias úteis × 8 h) para CADA responsável.
   Só entram cards do nível mais baixo (sem filhos), para não contar a mesma pessoa duas vezes.
   Fim de semana não conta. Capacity fixa: 8 h por dia útil (40 h por semana).
   Este arquivo roda no navegador (global `Cap`) e no Node (testes). */
(function (raiz) {
  const HORAS_DIA = 8, DIA = 864e5;
  const P = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const ISO = (ms) => new Date(ms).toISOString().slice(0, 10);
  const util = (ms) => { const w = new Date(ms).getUTCDay(); return w !== 0 && w !== 6; };
  const valida = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(P(s));

  /** Períodos consecutivos a partir de `ref` (semanas começando na segunda; meses começando no dia 1). */
  function periodos(modo, ref, n) {
    const out = [], t = P(ref);
    if (modo === "mes") {
      const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth();
      for (let i = 0; i < n; i++) out.push({ ini: ISO(Date.UTC(y, m + i, 1)), fim: ISO(Date.UTC(y, m + i + 1, 1) - DIA) });
    } else {
      const seg = t - ((new Date(t).getUTCDay() + 6) % 7) * DIA;
      for (let i = 0; i < n; i++) out.push({ ini: ISO(seg + i * 7 * DIA), fim: ISO(seg + i * 7 * DIA + 6 * DIA) });
    }
    for (const p of out) {
      p.dias = 0;
      for (let t2 = P(p.ini); t2 <= P(p.fim); t2 += DIA) if (util(t2)) p.dias++;
      p.cap = p.dias * HORAS_DIA;
    }
    return out;
  }

  /** dados = {users, boards, items}; opc = {modo, ref, n, boards:[ids]|null, concluidos, hoje} */
  function calcular(dados, opc) {
    const { users, boards, items } = dados;
    const modo = opc.modo || "semana", n = opc.n || (modo === "mes" ? 6 : 8);
    const pers = periodos(modo, opc.ref, n);
    const comFilho = new Set(items.filter((i) => i.parent).map((i) => i.parent));
    const cat = (it) => boards.find((b) => b.id === it.boardId)?.colunas.find((c) => c.id === it.col)?.cat;
    const linhas = new Map(users.map((u) => [u.id, { user: u, celulas: pers.map(() => ({ h: 0, porBoard: {}, cards: {} })) }]));
    const fora = [];
    for (const it of items) {
      if (comFilho.has(it.id)) continue;
      if (opc.boards && !opc.boards.includes(it.boardId)) continue;
      if (!opc.concluidos && cat(it) === "CONCLUIDO") continue;
      const ini = it.campos?.f_ini, fim = it.campos?.f_ent;
      const motivos = [];
      if (!it.resp || !it.resp.length) motivos.push("sem responsável");
      if (!valida(ini) || !valida(fim)) motivos.push("sem datas");
      else if (ini > fim) motivos.push("data de início depois da data fim");
      if (motivos.length) { fora.push({ item: it, motivo: motivos.join(" e ") }); continue; }
      pers.forEach((p, k) => {
        const a = Math.max(P(ini), P(p.ini)), b = Math.min(P(fim), P(p.fim));
        let dias = 0;
        for (let t = a; t <= b; t += DIA) if (util(t)) dias++;
        if (!dias) return;
        for (const uid of it.resp) {
          const l = linhas.get(uid); if (!l) continue;
          const c = l.celulas[k], h = dias * HORAS_DIA;
          c.h += h; c.porBoard[it.boardId] = (c.porBoard[it.boardId] || 0) + h; c.cards[it.id] = h;
        }
      });
    }
    const hoje = opc.hoje || ISO(Date.now());
    let atual = pers.findIndex((p) => hoje >= p.ini && hoje <= p.fim);
    const temAtual = atual >= 0; if (!temAtual) atual = 0;
    const lista = [...linhas.values()].sort((x, y) => x.user.nome.localeCompare(y.user.nome, "pt-BR"));
    const cap = pers[atual].cap;
    const resumo = {
      idx: atual, temAtual, pessoas: lista.length, capacity: cap * lista.length,
      carga: lista.reduce((s, l) => s + l.celulas[atual].h, 0),
      sobre: lista.filter((l) => l.celulas[atual].h > cap).length, fora: fora.length,
    };
    return { periodos: pers, linhas: lista, resumo, fora };
  }

  const classe = (h, cap) => (!h ? "vz" : h > cap ? "hi" : h > cap * 0.8 ? "mid" : "ok");
  const pct = (h, cap) => (cap ? Math.round((h / cap) * 100) : 0);
  const rotulo = (modo, p) => (modo === "mes" ? `${p.ini.slice(5, 7)}/${p.ini.slice(0, 4)}` : `${p.ini.slice(8)}/${p.ini.slice(5, 7)}`);

  function estado(U) {
    return U.cap || (U.cap = { modo: "semana", ref: null, bs: {}, concl: false, exp: {}, sel: null });
  }

  /** Ações da interface (op vem do data-op / data-in). */
  function acao(U, d, hoje) {
    const c = estado(U); if (!c.ref) c.ref = hoje;
    const passo = c.modo === "mes" ? 3 : 4;
    switch (d.op) {
      case "modo": c.modo = d.v; c.sel = null; break;
      case "nav": {
        const t = new Date(P(c.ref)), k = Number(d.v) * passo;
        if (c.modo === "mes") t.setUTCMonth(t.getUTCMonth() + k); else t.setUTCDate(t.getUTCDate() + k * 7);
        c.ref = ISO(t.getTime()); c.sel = null; break;
      }
      case "hoje": c.ref = hoje; c.sel = null; break;
      case "board": c.bs[d.id] = c.bs[d.id] === false; c.sel = null; break;
      case "concl": c.concl = !!d.v; c.sel = null; break;
      case "exp": c.exp[d.id] = !c.exp[d.id]; break;
      case "cel": c.sel = c.sel && c.sel.u === d.id && c.sel.k === Number(d.v) ? null : { u: d.id, k: Number(d.v) }; break;
      case "fcel": c.sel = null; break;
    }
  }

  /** HTML da página. H = {esc, av, fmtData, hoje, codigo, tchip}. */
  function pagina(S, U, H) {
    const c = estado(U); if (!c.ref) c.ref = H.hoje;
    const e = H.esc;
    if (!S.boards.length) return `<div class="painel" style="padding:24px">Crie um board para ver a capacity.</div>`;
    const ativos = S.boards.filter((b) => c.bs[b.id] !== false);
    const r = calcular({ users: S.users, boards: S.boards, items: S.items },
      { modo: c.modo, ref: c.ref, boards: ativos.map((b) => b.id), concluidos: c.concl, hoje: H.hoje });
    const ps = r.periodos, cor = (id) => S.boards.find((b) => b.id === id)?.cor || "#64748B";
    const nome = (id) => S.boards.find((b) => b.id === id)?.nome || "";
    const un = c.modo === "mes" ? "mês" : "semana", rs = r.resumo;
    const pc = pct(rs.carga, rs.capacity);
    const chips = `<div class="cap-chips">
      <div class="cap-chip"><b>${rs.capacity} h</b><small>capacity ${rs.temAtual ? `da ${un} atual` : `do primeiro ${un} exibido`} (${rs.pessoas} pessoas)</small></div>
      <div class="cap-chip"><b>${rs.carga} h · ${pc}%</b><small>carga ${rs.temAtual ? `da ${un} atual` : `do primeiro ${un} exibido`}</small></div>
      <div class="cap-chip ${rs.sobre ? "red" : ""}"><b>${rs.sobre ? "⚠ " : ""}${rs.sobre} ${rs.sobre === 1 ? "pessoa" : "pessoas"}</b><small>acima de 100%</small></div>
      <div class="cap-chip"><b>${rs.fora} ${rs.fora === 1 ? "card" : "cards"}</b><small>fora da conta (sem datas ou sem responsável)</small></div></div>`;
    const filtros = `<div class="cap-bar">
      <div class="cap-seg" role="group" aria-label="Escala">${[["semana", "Semana"], ["mes", "Mês"]].map(([k, t]) => `<button class="${c.modo === k ? "on" : ""}" data-a="cap" data-op="modo" data-v="${k}">${t}</button>`).join("")}</div>
      <div class="cap-seg"><button data-a="cap" data-op="nav" data-v="-1" aria-label="Anterior">◀</button><span class="cap-per">${H.fmtData(ps[0].ini)} – ${H.fmtData(ps[ps.length - 1].fim)}</span><button data-a="cap" data-op="nav" data-v="1" aria-label="Próximo">▶</button></div>
      <button class="btn s" data-a="cap" data-op="hoje">Hoje</button>
      <span class="cap-bs">${S.boards.map((b) => `<button class="cap-b ${c.bs[b.id] === false ? "off" : ""}" data-a="cap" data-op="board" data-id="${b.id}" aria-pressed="${c.bs[b.id] !== false}"><span class="dot" style="background:${b.cor}"></span>${e(b.nome)}</button>`).join("")}</span>
      <label class="cap-ck"><input type="checkbox" data-in="cap-concl" ${c.concl ? "checked" : ""}> Incluir concluídos</label></div>`;
    const cel = (l, k) => {
      const x = l.celulas[k], p = ps[k], cl = classe(x.h, p.cap);
      const stk = Object.entries(x.porBoard).map(([bid, h]) => `<i style="width:${(h / x.h) * 100}%;background:${cor(bid)}" title="${e(nome(bid))}: ${h} h"></i>`).join("");
      const sel = c.sel && c.sel.u === l.user.id && c.sel.k === k ? " sel" : "";
      return `<td><button class="cap-cel ${cl}${sel}" data-a="cap" data-op="cel" data-id="${l.user.id}" data-v="${k}" ${x.h ? "" : "disabled"} title="${e(l.user.nome)} · ${H.fmtData(p.ini)} – ${H.fmtData(p.fim)}">
        <b>${x.h} h${x.h ? ` · ${pct(x.h, p.cap)}%` : ""}</b>${x.h > p.cap ? `<span class="cap-tag">+${x.h - p.cap} h</span>` : ""}${stk ? `<span class="cap-stk">${stk}</span>` : ""}</button></td>`;
    };
    const linhas = r.linhas.map((l) => {
      const aberto = !!c.exp[l.user.id], boardsUsados = S.boards.filter((b) => l.celulas.some((x) => x.porBoard[b.id]));
      const cabeca = `<tr><td><button class="cap-pessoa" data-a="cap" data-op="exp" data-id="${l.user.id}" aria-expanded="${aberto}">${boardsUsados.length ? (aberto ? "▾" : "▸") : "&nbsp;&nbsp;"} ${H.av(l.user.id, 26)} <span>${e(l.user.nome)}</span></button></td>${ps.map((_, k) => cel(l, k)).join("")}</tr>`;
      const subs = aberto ? boardsUsados.map((b) => `<tr class="cap-sub"><td><span class="dot" style="background:${b.cor}"></span>${e(b.nome)}</td>${l.celulas.map((x) => `<td>${x.porBoard[b.id] ? x.porBoard[b.id] + " h" : "–"}</td>`).join("")}</tr>`).join("") : "";
      return cabeca + subs;
    }).join("");
    const atualK = rs.temAtual ? rs.idx : -1;
    const tabela = `<div class="painel cap-wrap"><table class="cap-tab"><thead><tr><th>Pessoa</th>${ps.map((p, k) => `<th class="${k === atualK ? "atual" : ""}">${rotulo(c.modo, p)}${k === atualK ? `<br><small>${un} atual</small>` : `<br><small>${p.cap} h</small>`}</th>`).join("")}</tr></thead><tbody>${linhas}</tbody></table></div>`;
    let det = "";
    if (c.sel) {
      const l = r.linhas.find((x) => x.user.id === c.sel.u), x = l && l.celulas[c.sel.k], p = ps[c.sel.k];
      if (x && x.h) {
        const cards = Object.entries(x.cards).map(([id, h]) => ({ it: S.items.find((i) => i.id === id), h })).filter((q) => q.it).sort((a, b) => b.h - a.h);
        det = `<div class="painel cap-det"><div class="linha" style="gap:8px"><b>${e(l.user.nome)}</b><span style="color:var(--suave)">· ${H.fmtData(p.ini)} – ${H.fmtData(p.fim)} · ${x.h} h de ${p.cap} h (${pct(x.h, p.cap)}%)</span><span class="sp"></span><button class="btn s" data-a="cap" data-op="fcel">Fechar</button></div>
          ${cards.map(({ it, h }) => `<button class="cap-card" data-a="abrir" data-id="${it.id}">${H.tchip(it.tipo)}<span class="cod">${e(H.codigo(it))}</span><span class="tit">${e(it.titulo)}</span><span class="bd"><span class="dot" style="background:${cor(it.boardId)}"></span>${e(nome(it.boardId))}</span><span class="per">${H.fmtData(it.campos.f_ini)} → ${H.fmtData(it.campos.f_ent)}</span><b>${h} h</b></button>`).join("")}</div>`;
      }
    }
    const foraHtml = r.fora.length ? `<details class="painel cap-fora"><summary>⚠ ${r.fora.length} ${r.fora.length === 1 ? "card ficou" : "cards ficaram"} fora da conta — corrija as datas ou o responsável</summary>
      ${r.fora.slice(0, 50).map(({ item: it, motivo }) => `<button class="cap-card" data-a="abrir" data-id="${it.id}">${H.tchip(it.tipo)}<span class="cod">${e(H.codigo(it))}</span><span class="tit">${e(it.titulo)}</span><span class="bd"><span class="dot" style="background:${cor(it.boardId)}"></span>${e(nome(it.boardId))}</span><span class="per" style="color:#B45309">${e(motivo)}</span></button>`).join("")}
      ${r.fora.length > 50 ? `<div style="padding:8px 14px;color:var(--suave)">… e mais ${r.fora.length - 50}.</div>` : ""}</details>` : "";
    return `<div class="cap-pg"><h1 class="cap-h">Capacity da equipe</h1>
      <p class="cap-sub0">Carga de cada pessoa a partir dos cards em que é responsável. Cada card com Data de início e Data fim vale <b>dias úteis × 8 h</b> por responsável; só o nível mais baixo da hierarquia é contado. Capacity fixa de 8 h por dia útil (40 h por semana).</p>
      ${filtros}${chips}${tabela}
      <div class="cap-leg"><span class="ok">até 80%</span><span class="mid">81–100%</span><span class="hi">acima de 100%</span><span>Barra colorida: distribuição por board · clique numa célula para ver os cards · ▸ abre as horas por board</span></div>
      ${det}${foraHtml}</div>`;
  }

  const Cap = { HORAS_DIA, periodos, calcular, pagina, acao, estado };
  if (typeof module !== "undefined" && module.exports) module.exports = Cap; else raiz.Cap = Cap;
})(typeof window !== "undefined" ? window : globalThis);
