"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, TriangleAlert } from "lucide-react";
import { Avatar } from "@/components/layout/Avatar";
import { TipoIcon } from "@/components/board/TipoIcon";
import { atualizarCardAction } from "@/server/actions-itens";
import { TIPO_INFO } from "@/lib/tipos";
import { addDias, contarAtrasos, diasDeAtraso, diffDias, hojeISO, paraMs, progressoGantt, spanDe, type NoGantt, type Span } from "@/lib/gantt";

export type GanttProps = { nos: NoGantt[]; campoIniId: string; campoFimId: string; podeEditar: boolean; onAbrir: (id: string) => void };
type Modo = "epics" | "projeto"; type Zoom = "semana" | "mes" | "trimestre";
const PX: Record<Zoom, number> = { semana: 26, mes: 8, trimestre: 3 };
const LARG_ESQ = 430;
const dm = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const maiuscula = (t: string) => t[0]!.toUpperCase() + t.slice(1);

type Linha = { no: NoGantt; n: number; tem: boolean };

export function GanttView({ nos, campoIniId, campoFimId, podeEditar, onAbrir }: GanttProps) {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>("epics");
  const [zoom, setZoom] = useState<Zoom>("mes");
  const [proj, setProj] = useState("");
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [arr, setArr] = useState<{ id: string; modo: "m" | "l" | "r"; dd: number } | null>(null);
  const [erro, setErro] = useState("");
  const inicio = useRef<{ x: number; id: string; modo: "m" | "l" | "r"; span: Span } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const px = PX[zoom]; const hoje = hojeISO();

  const filhosDe = useMemo(() => { const m = new Map<string | null, NoGantt[]>(); for (const n of nos) m.set(n.parentId, [...(m.get(n.parentId) ?? []), n]); return (id: string) => m.get(id) ?? []; }, [nos]);
  const features = nos.filter((n) => n.tipo === "FEATURE");
  const featSel = features.find((f) => f.id === proj) ?? features[0];

  const linhas = useMemo(() => {
    const out: Linha[] = [];
    const add = (no: NoGantt, n: number) => {
      const fs = modo === "epics" ? (no.tipo === "EPIC" ? filhosDe(no.id).filter((x) => x.tipo === "FEATURE") : [])
        : no.tipo === "FEATURE" ? filhosDe(no.id).filter((x) => x.tipo === "USER_STORY") : no.tipo === "USER_STORY" ? filhosDe(no.id).filter((x) => x.tipo === "TASK") : [];
      out.push({ no, n, tem: fs.length > 0 });
      if (!fechados.has(no.id)) fs.forEach((f) => add(f, n + 1));
    };
    if (modo === "epics") nos.filter((n) => n.tipo === "EPIC").forEach((e) => add(e, 0));
    else if (featSel) add(featSel, 0);
    return out;
  }, [modo, nos, fechados, filhosDe, featSel]);

  const spanDoNo = (no: NoGantt): Span | null => {
    const base = spanDe(no, filhosDe);
    if (arr && arr.id === no.id && base) {
      if (arr.modo === "m") return { ...base, ini: addDias(base.ini, arr.dd), fim: addDias(base.fim, arr.dd) };
      if (arr.modo === "l") return { ...base, ini: addDias(base.ini, Math.min(arr.dd, diffDias(base.ini, base.fim))) };
      return { ...base, fim: addDias(base.fim, Math.max(arr.dd, -diffDias(base.ini, base.fim))) };
    }
    return base;
  };
  const spans = linhas.map((l) => spanDoNo(l.no));
  const datados = spans.filter((s): s is Span => !!s);
  const min = [hoje, ...datados.map((s) => s.ini)].sort()[0]!;
  const max = [hoje, ...datados.map((s) => s.fim)].sort().at(-1)!;
  let A = addDias(min, -7); A = addDias(A, -((new Date(paraMs(A)).getUTCDay() + 6) % 7));
  const dias = Math.max(diffDias(A, addDias(max, 21)), Math.ceil(900 / px));
  const B = addDias(A, dias); const W = dias * px;
  const X = (iso: string) => diffDias(A, iso) * px;

  const meses: { ini: string; fim: string }[] = [];
  for (let d = new Date(paraMs(A)); +d < paraMs(B); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    const ini = d.toISOString().slice(0, 10); const prox = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
    meses.push({ ini: ini < A ? A : ini, fim: prox > B ? B : prox });
  }
  const totalAtrasos = nos.filter((n) => n.tipo === "EPIC").reduce((t, e) => t + contarAtrasos(e, nos, hoje), 0);

  useEffect(() => { if (wrap.current) wrap.current.scrollLeft = Math.max(0, diffDias(A, hoje) * px - 120); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [modo, zoom, proj]);
  const irHoje = () => { if (wrap.current) wrap.current.scrollTo({ left: Math.max(0, X(hoje) - 120), behavior: "smooth" }); };

  function iniciar(e: React.PointerEvent, no: NoGantt, modoArr: "m" | "l" | "r") {
    const sp = spanDe(no, filhosDe); if (!sp || sp.derivado || !podeEditar) return;
    e.currentTarget.setPointerCapture(e.pointerId); e.stopPropagation();
    inicio.current = { x: e.clientX, id: no.id, modo: modoArr, span: sp }; setArr({ id: no.id, modo: modoArr, dd: 0 });
  }
  function mover(e: React.PointerEvent) { const i = inicio.current; if (i) setArr({ id: i.id, modo: i.modo, dd: Math.round((e.clientX - i.x) / px) }); }
  async function soltar() {
    const i = inicio.current; inicio.current = null; const a = arr; setArr(null);
    if (!i || !a || a.dd === 0) return;
    let ini = i.span.ini, fim = i.span.fim;
    if (a.modo === "m") { ini = addDias(ini, a.dd); fim = addDias(fim, a.dd); }
    else if (a.modo === "l") ini = addDias(ini, Math.min(a.dd, diffDias(ini, fim)));
    else fim = addDias(fim, Math.max(a.dd, -diffDias(ini, fim)));
    const r = await atualizarCardAction(i.id, { campos: { [campoIniId]: ini, [campoFimId]: fim } });
    if (!r.ok) setErro(r.erro); else { setErro(""); router.refresh(); }
  }
  async function definirDatas(id: string) {
    const r = await atualizarCardAction(id, { campos: { [campoIniId]: hoje, [campoFimId]: addDias(hoje, 7) } });
    if (!r.ok) setErro(r.erro); else router.refresh();
  }

  if (!campoIniId || !campoFimId) return <p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">Os campos &ldquo;Data de início&rdquo; e &ldquo;Data de entrega&rdquo; não existem. Rode <code>npm run db:seed</code> para criá-los.</p>;

  const seg = (ativo: boolean) => `px-3 py-1.5 text-sm border-r border-borda last:border-0 ${ativo ? "bg-teal-100 font-semibold text-teal-900" : "bg-white"}`;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Tipo de Gantt" className="flex overflow-hidden rounded-lg border border-borda">
          <button type="button" className={seg(modo === "epics")} aria-pressed={modo === "epics"} onClick={() => { setModo("epics"); setFechados(new Set()); }}>Epics e Features</button>
          <button type="button" className={seg(modo === "projeto")} aria-pressed={modo === "projeto"} onClick={() => { setModo("projeto"); setFechados(new Set()); }}>Projeto (Feature)</button>
        </div>
        {modo === "projeto" && (
          <label className="flex items-center gap-2 text-sm">Projeto:
            <select className="campo w-auto" value={featSel?.id ?? ""} onChange={(e) => { setProj(e.target.value); setFechados(new Set()); }} aria-label="Projeto">
              {features.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.titulo}</option>)}</select></label>)}
        {totalAtrasos > 0 && <span role="status" className="flex items-center gap-1 rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white"><TriangleAlert size={13} aria-hidden />{totalAtrasos} {totalAtrasos === 1 ? "item em atraso" : "itens em atraso"}</span>}
        <span className="ml-auto" />
        <div role="group" aria-label="Zoom" className="flex overflow-hidden rounded-lg border border-borda">
          {([["semana", "Semana"], ["mes", "Mês"], ["trimestre", "Trimestre"]] as const).map(([k, n]) => <button key={k} type="button" className={seg(zoom === k)} aria-pressed={zoom === k} onClick={() => setZoom(k)}>{n}</button>)}</div>
        <button type="button" className="btn" onClick={irHoje}>Hoje</button>
        <button type="button" className="btn" onClick={() => setFechados(new Set())}>Expandir tudo</button>
        <button type="button" className="btn" onClick={() => setFechados(new Set(linhas.filter((l) => l.tem).map((l) => l.no.id)))}>Recolher tudo</button>
      </div>
      {erro && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}

      <div ref={wrap} className="relative overflow-auto rounded-xl border border-borda bg-white" style={{ height: "calc(100vh - 330px)", minHeight: 300 }} data-testid="gantt">
        <div className="relative" style={{ width: LARG_ESQ + W }}>
          <div className="sticky top-0 z-20 flex" style={{ height: 52 }}>
            <div className="sticky left-0 z-10 flex items-center border-b border-r border-borda bg-fundo px-3 text-xs font-medium uppercase tracking-wide text-suave" style={{ width: LARG_ESQ }}>{modo === "epics" ? "Epic / Feature" : `Projeto: ${featSel?.titulo ?? ""}`}</div>
            <div className="relative border-b border-borda bg-fundo" style={{ width: W }}>
              {meses.map((m) => {
                const l = diffDias(A, m.ini) * px, w = diffDias(m.ini, m.fim) * px;
                const semanas: string[] = []; if (zoom !== "trimestre") for (let d = m.ini; d < m.fim; d = addDias(d, 1)) if (new Date(paraMs(d)).getUTCDay() === 1) semanas.push(d);
                return (<div key={m.ini} className="absolute bottom-0 top-0 border-l border-borda px-2 py-1 text-xs text-suave" style={{ left: l, width: w }}>
                  <b className="block text-[13px] text-texto">{maiuscula(new Date(paraMs(m.ini)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" }))} {m.ini.slice(0, 4)}</b>
                  {semanas.map((d) => <span key={d} className="absolute text-[10px]" style={{ top: 30, left: diffDias(m.ini, d) * px }}>{Number(d.slice(8))}</span>)}</div>);
              })}
            </div>
          </div>

          {linhas.map(({ no, n, tem }, i) => {
            const sp = spans[i] ?? null; const cor = TIPO_INFO[no.tipo].cor;
            const atraso = diasDeAtraso(no, sp, hoje); const nAtr = contarAtrasos(no, nos, hoje);
            const resumo = no.tipo === "EPIC" || no.tipo === "FEATURE";
            const x = sp ? X(sp.ini) : 0; const w = sp ? Math.max((diffDias(sp.ini, sp.fim) + 1) * px, 8) : 0;
            const pc = progressoGantt(no, filhosDe);
            const dt = sp ? `${dm(sp.ini)} → ${dm(sp.fim)}` : "";
            const editavel = !!sp && !sp.derivado && podeEditar;
            return (
              <div key={no.id} className="flex border-b border-[#F0F0EC]" style={{ height: 42, background: atraso ? "#FEF2F2" : undefined }}>
                <div className="sticky left-0 z-10 flex items-center gap-2 whitespace-nowrap border-r border-borda px-3" style={{ width: LARG_ESQ, paddingLeft: 12 + n * 22, background: atraso ? "#FEF2F2" : "#fff" }}>
                  {tem ? <button type="button" aria-expanded={!fechados.has(no.id)} aria-label={`${fechados.has(no.id) ? "Expandir" : "Recolher"} ${no.titulo}`} className="rounded p-0.5 hover:bg-gray-100"
                    onClick={() => setFechados((s) => { const x2 = new Set(s); if (x2.has(no.id)) x2.delete(no.id); else x2.add(no.id); return x2; })}>{fechados.has(no.id) ? <ChevronRight size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}</button> : <span className="w-5" />}
                  {atraso > 0 && <TriangleAlert size={15} className="text-red-600" aria-label="Em atraso" />}
                  <TipoIcon tipo={no.tipo} tamanho={18} /><span className="text-xs text-suave">{no.codigo}</span>
                  <button type="button" onClick={() => onAbrir(no.id)} title={no.titulo} className={`min-w-0 flex-1 truncate text-left text-sm hover:underline ${resumo ? "font-bold" : ""} ${atraso ? "font-bold text-red-800" : ""}`}>{no.titulo}</button>
                  {atraso === 0 && nAtr > 0 && <span title={`${nAtr} em atraso`} className="flex items-center gap-0.5 rounded bg-red-600 px-1.5 text-[11px] font-bold text-white"><TriangleAlert size={10} aria-hidden />{nAtr}</span>}
                  {no.resp && <Avatar nome={no.resp.nome} cor={no.resp.cor} tamanho={22} />}
                  <span className="w-9 text-right text-xs text-suave">{pc}%</span>
                </div>
                <div className="relative shrink-0" style={{ width: W, backgroundImage: "linear-gradient(to right,#F0F0EC 1px,transparent 1px)", backgroundSize: `${px * 7}px 100%`, backgroundColor: atraso ? "#FEF2F2" : undefined }}>
                  {!sp && <button type="button" disabled={!podeEditar} className="btn absolute top-1.5 px-2 py-1 text-xs" style={{ left: X(hoje) + 8 }} onClick={() => definirDatas(no.id)}>definir datas</button>}
                  {sp && resumo && <div role="img" className="absolute rounded-sm" style={{ left: x, width: w, top: 16, height: 10, background: cor }} aria-label={`${no.titulo}: ${dt}`} />}
                  {sp && !resumo && (
                    <div role="img" aria-label={`${no.titulo}: ${dt}${atraso ? `, ${atraso} dias de atraso` : ""}`}
                      onPointerDown={(e) => iniciar(e, no, "m")} onPointerMove={mover} onPointerUp={soltar}
                      className={`absolute flex items-center overflow-hidden whitespace-nowrap rounded-md px-2 text-[11px] font-bold text-white ${editavel ? "cursor-grab" : ""}`}
                      style={{ left: x, width: w, top: 10, height: 22, touchAction: "none", background: atraso ? "repeating-linear-gradient(45deg,#DC2626 0 7px,#991B1B 7px 14px)" : cor, boxShadow: atraso ? "0 0 0 2px #fff,0 0 0 4px #DC2626" : undefined }}>
                      <i className="absolute inset-y-0 left-0 bg-black/30" style={{ width: `${pc}%` }} /><span className="relative">{pc}%</span>
                      {editavel && (<><b className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" onPointerDown={(e) => iniciar(e, no, "l")} onPointerMove={mover} onPointerUp={soltar} />
                        <b className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" onPointerDown={(e) => iniciar(e, no, "r")} onPointerMove={mover} onPointerUp={soltar} /></>)}
                    </div>)}
                  {sp && <span className={`absolute top-3 whitespace-nowrap text-[11px] ${atraso ? "rounded bg-red-100 px-1.5 font-bold text-red-800" : "text-suave"}`} style={{ left: x + w + 8 }}>{atraso ? `⚠ ${atraso} ${atraso === 1 ? "dia" : "dias"} de atraso · ${dt}` : dt}</span>}
                </div>
              </div>
            );
          })}
          {linhas.length === 0 && <p className="p-8 text-sm text-suave">Nenhum item para exibir. Crie Epics, Features e defina as datas de início e entrega.</p>}
          <div className="pointer-events-none absolute z-10 border-l-2 border-red-600" style={{ left: LARG_ESQ + X(hoje) + px / 2, top: 0, bottom: 0 }}><em className="absolute left-1 rounded bg-red-600 px-1.5 text-[10px] not-italic text-white" style={{ top: 34 }}>Hoje</em></div>
        </div>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-4 text-xs text-suave">
        {(["EPIC", "FEATURE", "USER_STORY", "TASK"] as const).map((t) => <span key={t} className="flex items-center gap-1"><TipoIcon tipo={t} tamanho={12} />{TIPO_INFO[t].nome}</span>)}
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: "repeating-linear-gradient(45deg,#DC2626 0 4px,#991B1B 4px 8px)" }} />Em atraso</span>
        <span>Epic e Feature: datas calculadas pelos filhos · arraste a barra de Story/Task para mudar as datas, ou a ponta para redimensionar</span>
      </p>
    </div>
  );
}
