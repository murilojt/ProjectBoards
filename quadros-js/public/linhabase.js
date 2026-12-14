"use strict";
/* ===== Linhas de base (planejado original) =====
   Cada linha de base é uma fotografia das datas (início e fim) de todos os cards de um board.
   A primeira é a original (primeiro cronograma que entrou no board); novas versões guardam replanejamentos.
   Usa as funções do app (S, U, board, filhosDe, esc, fmtData, diffI, pode, toast, render, epicSel) e dois adaptadores:
   `salvarLinhaBase(boardId, nome)` e `exportarCards(boardId, epicId)`. Este mesmo arquivo roda no quadros-js e na demo. */

const LB = {
  lista: (b) => (S.linhasBase || []).filter((l) => l.boardId === b.id),
  /** Linha de base escolhida para comparar (padrão: a original, a primeira). */
  sel(b) {
    const l = LB.lista(b), id = (U.lb ||= {})[b.id];
    return l.find((x) => x.id === id) || l[0] || null;
  },
  proprio(it, base) {
    const d = base.dados[it.id];
    if (!d || (!d[0] && !d[1])) return null;
    const a = d[0] || d[1], z = d[1] || d[0];
    return a <= z ? { ini: a, fim: z } : { ini: z, fim: a };
  },
  /** Mesma regra do spanDe (pais = união dos filhos), mas com as datas da linha de base. Null se o item não existia na base. */
  span(it, base) {
    if (!base) return null;
    const juntarB = (l) => (l.length ? { ini: l.reduce((m, x) => (x.ini < m ? x.ini : m), l[0].ini), fim: l.reduce((m, x) => (x.fim > m ? x.fim : m), l[0].fim) } : null);
    const fs = () => filhosDe(it.id).filter((f) => f.tipo !== "BUG").map((f) => LB.span(f, base)).filter(Boolean);
    if (["INITIATIVE", "EPIC", "FEATURE"].includes(it.tipo)) return juntarB(fs()) || LB.proprio(it, base);
    if (it.tipo === "USER_STORY") return LB.proprio(it, base) || juntarB(fs());
    return LB.proprio(it, base);
  },
  /** Desvio do fim, em dias corridos: positivo = terminará depois do planejado. Null se não há base ou datas. */
  desvio(it, base) {
    const a = spanDe(it), z = LB.span(it, base);
    return a && z ? diffI(z.fim, a.fim) : null;
  },
  txtDesvio(d) { return d == null ? "—" : d > 0 ? `+${d} d` : d < 0 ? `−${-d} d` : "0"; },
  clsDesvio(d) { return d > 0 ? "pos" : d < 0 ? "neg" : ""; },
  data: (t) => new Date(t).toLocaleDateString("pt-BR"),

  /** Barra: escolha da linha de base, salvar nova versão e exportar para Excel (respeita o filtro de Epic). */
  bar(b) {
    const l = LB.lista(b), s = LB.sel(b);
    const ed = pode("edit");
    return `<label class="linha" style="gap:6px">Linha de base: ${l.length
      ? `<select class="c" data-in="lb-sel" aria-label="Linha de base para comparar" style="max-width:260px">${l.map((x, k) => `<option value="${x.id}" ${s && x.id === s.id ? "selected" : ""}>${k + 1}. ${esc(x.nome)} · ${LB.data(x.criada)}</option>`).join("")}</select>`
      : `<span style="color:var(--suave)">nenhuma ainda</span>`}</label>
      ${ed ? `<button class="btn" data-a="lb-save" title="Guarda as datas atuais como uma nova versão do planejamento">＋ Salvar linha de base</button>` : ""}
      <button class="btn" data-a="lb-exp" title="Exporta os cards ${epicSel(b) ? "do filtro atual" : "do board"} para Excel; edite as datas e importe de volta">⇩ Exportar Excel</button>`;
  },
};

document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-a^='lb-']"); if (!el) return;
  const b = S.boards.find((x) => x.id === el.dataset.board) || board(), a = el.dataset.a;
  if (a === "lb-exp") { exportarCards(b.id, epicSel(b)); return; }
  if (a === "lb-save") {
    const n = LB.lista(b).length + 1;
    const nome = window.prompt("Nome da nova linha de base (guarda as datas atuais de todos os cards deste board):", `Linha de base ${n}`);
    if (nome === null) return;
    const r = await salvarLinhaBase(b.id, nome);
    if (!r || !r.erro) { toast("Linha de base salva."); (U.lb ||= {})[b.id] = (S.linhasBase || []).filter((l) => l.boardId === b.id).at(-1)?.id; }
    render();
  }
});
document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-in='lb-sel']"); if (!el) return;
  (U.lb ||= {})[board().id] = el.value; render();
});
