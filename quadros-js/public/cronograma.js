"use strict";
/* ===== Cronograma (tabela hierárquica das datas) =====
   Usa as funções do app (S, U, spanDe, diasAtraso, contaAtrasos, pctG, filhosDe, cat, codigo, tchip, av, esc,
   fmtData, hoje, diffI, pode, toast, render) e o adaptador `setCampos(id, {campo: valor})`.
   Este mesmo arquivo roda no quadros-js e na demo. */

const CR_SIT = { atraso: "Em atraso", andamento: "Em andamento", planejado: "Planejado", concluido: "Concluído", semdatas: "Sem datas" };
const crTipoOrd = (t) => ["INITIATIVE", "EPIC", "FEATURE", "USER_STORY", "TASK", "BUG"].indexOf(t);

function crDiasUteis(a, b) {
  let n = 0;
  const d = new Date(a + "T00:00:00Z"), z = new Date(b + "T00:00:00Z");
  for (; d <= z; d.setUTCDate(d.getUTCDate() + 1)) { const w = d.getUTCDay(); if (w && w < 6) n++; }
  return n;
}

/** Situação do card: { k, txt }. */
function crSit(it) {
  const sp = spanDe(it), h = hoje(), pai = ["INITIATIVE", "EPIC", "FEATURE"].includes(it.tipo);
  const fechado = pai ? filhosDe(it.id).length > 0 && pctG(it) === 100 : cat(it) === "CONCLUIDO";
  if (fechado) {
    const ent = it.campos.f_conc;
    if (!pai && ent && sp) { const d = diffI(sp.fim, ent); return d > 0 ? { k: "atraso", txt: `Entregue com ${d} d de atraso` } : { k: "concluido", txt: "Entregue no prazo" }; }
    return { k: "concluido", txt: "Concluído" };
  }
  if (!sp) return { k: "semdatas", txt: "Sem datas" };
  if (pai) { const n = contaAtrasos(it); if (n) return { k: "atraso", txt: `⚠ ${n} ${n === 1 ? "item" : "itens"} em atraso` }; }
  else if (sp.fim < h) return { k: "atraso", txt: `⚠ ${diffI(sp.fim, h)} d de atraso` };
  if (sp.ini > h) return { k: "planejado", txt: `Começa em ${diffI(h, sp.ini)} d` };
  return { k: "andamento", txt: sp.fim === h ? "Entrega hoje" : `${diffI(h, sp.fim)} d restantes` };
}

const crCfg = () => (U.cr ||= { fech: new Set(), sit: "", resp: "" });

function crArvore(b) {
  const todos = S.items.filter((i) => i.boardId === b.id);
  const filhos = (id) => todos.filter((i) => i.parent === id).sort((a, z) => crTipoOrd(a.tipo) - crTipoOrd(z.tipo) || a.num - z.num);
  const raiz = todos.filter((i) => !i.parent).sort((a, z) => crTipoOrd(a.tipo) - crTipoOrd(z.tipo) || a.num - z.num);
  return { raiz, filhos };
}

function crLinhas(b) {
  const c = crCfg(), { raiz, filhos } = crArvore(b), filtrando = !!(c.sit || c.resp);
  const ok = (it) => (!c.sit || crSit(it).k === c.sit) && (!c.resp || it.resp.includes(c.resp));
  const rows = [];
  // devolve true se o item ou algum descendente passa no filtro (os ascendentes de um achado ficam visíveis)
  const visita = (it, n) => {
    const fs = filhos(it.id), mark = rows.length;
    rows.push({ it, n, tem: fs.length > 0 });
    let achou = ok(it);
    const aberto = filtrando || !c.fech.has(it.id);
    for (const f of fs) { if (visita(f, n + 1)) achou = true; }
    if (!aberto) rows.length = mark + 1; // recolhido: descarta as linhas dos filhos
    if (!achou) rows.length = mark;
    return achou;
  };
  (epicSel(b) ? [item(epicSel(b))] : raiz).forEach((r) => visita(r, 0));
  return rows;
}

function cronogramaBar(b) {
  const c = crCfg();
  const raiz = epicSel(b) ? [item(epicSel(b))] : S.items.filter((i) => i.boardId === b.id && !i.parent);
  const todosAtr = raiz.reduce((t, e) => t + contaAtrasos(e), 0);
  return `<div class="linha" style="margin-bottom:14px">
    ${epicSelect(b)}
    <select class="c" data-in="cr-sit" aria-label="Situação"><option value="">Situação: todas</option>${Object.entries(CR_SIT).map(([k, v]) => `<option value="${k}" ${c.sit === k ? "selected" : ""}>${v}</option>`).join("")}</select>
    <select class="c" data-in="cr-resp" aria-label="Responsável"><option value="">Responsável: todos</option>${S.users.map((u) => `<option value="${u.id}" ${c.resp === u.id ? "selected" : ""}>${esc(u.nome)}</option>`).join("")}</select>
    ${todosAtr ? `<span class="atrchip" role="status">⚠ ${todosAtr} ${todosAtr === 1 ? "item em atraso" : "itens em atraso"}</span>` : ""}
    <span class="sp"></span><button class="btn" data-a="cr-exp">Expandir tudo</button><button class="btn" data-a="cr-col">Recolher tudo</button></div>
    <div class="linha" style="margin:-4px 0 14px">${LB.bar(b)}</div>`;
}

function cronograma(b) {
  const c = crCfg(), rows = crLinhas(b), ed = pode("edit"), h = hoje(), base = LB.sel(b);
  const temCampo = (it, id) => camposDe(it.tipo, b).some((x) => x.id === id);
  const dataCel = (it, campo, sp, pai) => {
    const v = it.campos[campo] || "";
    const calc = (["INITIATIVE", "EPIC", "FEATURE"].includes(it.tipo)) && pai;
    if (calc || !temCampo(it, campo)) {
      const t = sp ? (campo === "f_ini" ? sp.ini : sp.fim) : "";
      return `<span class="cr-calc" title="${calc ? "Calculado a partir dos itens filhos" : ""}">${t ? fmtData(t) : "—"}</span>`;
    }
    return `<input type="date" class="c cr-d" data-in="cr-data" data-id="${it.id}" data-campo="${campo}" value="${esc(v)}" ${ed ? "" : "disabled"} aria-label="${campo === "f_ini" ? "Data de início" : "Data fim"} de ${esc(it.titulo)}">`;
  };
  const corpo = rows.map(({ it, n, tem }) => {
    const sp = spanDe(it), s = crSit(it), pai = tem && (["INITIATIVE", "EPIC", "FEATURE"].includes(it.tipo));
    const comFilhosDatas = pai && filhosDe(it.id).some((f) => spanDe(f));
    const aberto = !c.fech.has(it.id), neg = ["INITIATIVE", "EPIC", "FEATURE"].includes(it.tipo);
    const dur = sp ? crDiasUteis(sp.ini, sp.fim) : null, pc = pctG(it);
    const col = S.boards.find((x) => x.id === it.boardId)?.colunas.find((x) => x.id === it.col);
    const bs = base ? LB.span(it, base) : null, dv = base ? LB.desvio(it, base) : null;
    const baseCels = base ? `<td class="cr-n cr-b">${bs ? fmtData(bs.ini) : "—"}</td><td class="cr-n cr-b">${bs ? fmtData(bs.fim) : "—"}</td><td class="cr-n lb-dv ${LB.clsDesvio(dv)}" title="${dv == null ? (bs ? "" : "Item sem datas na linha de base (criado depois ou sem datas)") : "Fim atual menos o fim da linha de base"}">${bs || dv != null ? LB.txtDesvio(dv) : "novo"}</td>` : "";
    return `<tr class="cr-l ${s.k === "atraso" && s.txt.startsWith("⚠") ? "cr-atr" : ""}">
      <td><div class="linha" style="gap:6px;flex-wrap:nowrap;padding-left:${n * 20}px">${tem ? `<button class="btn s cr-t" data-a="cr-tg" data-id="${it.id}" aria-expanded="${aberto}" aria-label="${aberto ? "Recolher" : "Expandir"}">${aberto ? "▾" : "▸"}</button>` : '<span class="cr-t"></span>'}
        ${tchip(it.tipo)}<span class="cr-cod">${codigo(it)}</span><button class="cr-tit ${neg ? "neg" : ""}" data-a="abrir" data-id="${it.id}" title="${esc(it.titulo)}">${esc(it.titulo)}</button></div></td>
      <td>${it.resp.length ? avs(it.resp) : '<span class="cr-calc">—</span>'}</td>
      <td><span class="chip">${esc(col?.nome || "")}</span></td>
      <td>${dataCel(it, "f_ini", sp, comFilhosDatas)}</td><td>${dataCel(it, "f_ent", sp, comFilhosDatas)}</td>${baseCels}
      <td class="cr-n">${dur != null ? dur + " d" : "—"}</td>
      <td class="cr-n">${it.campos.f_conc ? fmtData(it.campos.f_conc) : "—"}</td>
      <td><span class="cr-s ${s.k}">${esc(s.txt)}</span></td>
      <td><span class="linha" style="gap:6px;flex-wrap:nowrap"><span class="bar" style="flex:1;min-width:50px" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pc}%"></i></span><span class="cr-n" style="width:34px">${pc}%</span></span></td></tr>`;
  }).join("");
  return `${cronogramaBar(b)}<div class="painel" style="overflow:auto"><table class="cr-tab"><caption style="position:absolute;left:-9999px">Cronograma do board</caption>
    <thead><tr><th>Item</th><th>Responsável</th><th>Status</th><th>Início</th><th>Fim</th>${base ? '<th class="cr-n cr-b" title="Início planejado na linha de base">Início base</th><th class="cr-n cr-b" title="Fim planejado na linha de base">Fim base</th><th class="cr-n" title="Fim atual − fim da linha de base">Desvio</th>' : ""}<th class="cr-n">Duração</th><th class="cr-n">Entrega</th><th>Situação</th><th>Progresso</th></tr></thead>
    <tbody>${corpo || `<tr><td colspan="${base ? 12 : 9}" style="text-align:center;padding:30px;color:var(--suave)">${c.sit || c.resp ? "Nenhum item com esse filtro." : "Este board ainda não tem cards."}</td></tr>`}</tbody></table></div>
    <p style="font-size:12px;color:var(--suave)">Duração em dias úteis. Datas de Initiatives, Epics e Features são calculadas a partir dos itens filhos; nos demais, edite direto na tabela. Desvio = fim atual − fim da linha de base (vermelho = atrasou; verde = adiantou).</p>`;
}

/* eventos próprios da visão */
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a^='cr-']"); if (!el) return;
  const c = crCfg(), a = el.dataset.a;
  if (a === "cr-tg") { c.fech.has(el.dataset.id) ? c.fech.delete(el.dataset.id) : c.fech.add(el.dataset.id); }
  else if (a === "cr-exp") c.fech = new Set();
  else if (a === "cr-col") c.fech = new Set(crLinhas(board()).filter((r) => r.tem).map((r) => r.it.id));
  render();
});
document.addEventListener("change", async (e) => {
  const el = e.target.closest("[data-in^='cr-']"); if (!el) return;
  const c = crCfg(), k = el.dataset.in;
  if (k === "cr-sit") { c.sit = el.value; render(); return; }
  if (k === "cr-resp") { c.resp = el.value; render(); return; }
  if (k === "cr-data") {
    const it = item(el.dataset.id); if (!it) return;
    const campo = el.dataset.campo, novo = el.value || "";
    const ini = campo === "f_ini" ? novo : it.campos.f_ini || "", fim = campo === "f_ent" ? novo : it.campos.f_ent || "";
    if (ini && fim && ini > fim) { toast("A data de início não pode ser depois da data fim."); render(); return; }
    const r = await setCampos(it.id, { [campo]: novo || null });
    if (!r || !r.erro) toast("Data atualizada.");
    render();
  }
});
