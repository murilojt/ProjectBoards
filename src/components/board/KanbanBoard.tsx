"use client";
import { useMemo, useState, useTransition, useEffect } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors, useDraggable, useDroppable, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { Filter, LayoutList, Plus, Rows3, Settings, X, GanttChart, ListTree } from "lucide-react";
import { CardView } from "./CardView";
import { NivelSelect, type Nivel } from "./NivelSelect";
import { NovoCardDialog, type DialogoInicial, type ItemLeve, type ColunaLeve } from "./NovoCardDialog";
import { Chip } from "./Chip";
import { TipoChip, TipoIcon } from "./TipoIcon";
import { Avatar } from "@/components/layout/Avatar";
import { GanttView, type GanttProps } from "@/components/gantt/GanttView";
import { CardDetail, type DetalheProps } from "@/components/card-detail/CardDetail";
import { moverCardAction, concluirCardAction, salvarPreferenciaAction } from "@/server/actions-itens";
import { TIPO_INFO } from "@/lib/tipos";
import type { CardData, Pessoa } from "@/lib/cardData";
import type { SecaoDoForm } from "@/server/services/fields";
import type { TipoCard } from "@prisma/client";

type Coluna = ColunaLeve & { limiteWip: number | null; categoria: string };
const DICA: Record<Nivel, string> = { EPIC: "Cada Epic lista suas Features", FEATURE: "Cada Feature lista suas User Stories", USER_STORY: "Cada User Story lista suas Tasks e Bugs" };

function doNivel(cards: CardData[], nivel: Nivel) {
  if (nivel === "USER_STORY") return cards.filter((c) => c.tipo === "USER_STORY" || (c.tipo === "BUG" && !c.parent));
  return cards.filter((c) => c.tipo === nivel);
}

function CardArrastavel(props: React.ComponentProps<typeof CardView> & { desabilitado: boolean }) {
  const { desabilitado, ...resto } = props;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: props.card.id, disabled: desabilitado });
  const { setNodeRef: dropRef } = useDroppable({ id: `card:${props.card.id}` });
  return (
    <div ref={(n) => { setNodeRef(n); dropRef(n); }} style={{ opacity: isDragging ? 0.4 : 1 }}>
      {/* A alça de arrastar é o próprio card, exceto botões/inputs (dnd-kit ignora por distância de ativação). */}
      <div {...attributes} {...listeners} tabIndex={-1} role="presentation"><CardView {...resto} /></div>
    </div>
  );
}

function ColunaView({ coluna, qtd, children }: { coluna: Coluna; qtd: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${coluna.id}` });
  const excedeu = coluna.limiteWip !== null && qtd > coluna.limiteWip;
  return (
    <section ref={setNodeRef} aria-label={coluna.nome} className={`w-80 shrink-0 rounded-xl p-3 ${isOver ? "bg-teal-50" : "bg-black/[0.03]"}`}>
      <h2 className="flex items-center gap-2 px-1 pb-3 text-sm font-semibold">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: coluna.cor }} aria-hidden />{coluna.nome}
        <span className="font-normal text-suave">{qtd}</span>
        {coluna.limiteWip !== null && (
          <span className={`ml-1 rounded px-1.5 text-xs font-medium ${excedeu ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-900"}`}>WIP {qtd} / {coluna.limiteWip}</span>
        )}
      </h2>
      <div className="min-h-16 space-y-3">{children}</div>
    </section>
  );
}

export type KanbanProps = {
  boardId: string; boardNome: string; cards: CardData[]; colunas: Coluna[]; pessoas: Pessoa[];
  formularios: Record<TipoCard, SecaoDoForm[]>; itensLeves: ItemLeve[]; podeEditar: boolean;
  prefs: { nivel: Nivel; visao: "board" | "lista" | "gantt"; filhosExpandidos: boolean };
  exibir: { mostrarPai: boolean; mostrarProgresso: boolean }; gantt: Pick<GanttProps, "nos" | "campoIniId" | "campoFimId">;
  camposLista: { id: string; nome: string; opcoes: string[] }[]; detalhe: DetalheProps | null;
};

export function KanbanBoard(p: KanbanProps) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams();
  const [cards, setCards] = useState(p.cards);
  useEffect(() => setCards(p.cards), [p.cards]);
  const [nivel, setNivel] = useState(p.prefs.nivel);
  const [visao, setVisao] = useState(p.prefs.visao);
  const [expandidoGlobal, setExpandidoGlobal] = useState(p.prefs.filhosExpandidos);
  const [aberto, setAberto] = useState<Record<string, boolean | undefined>>({});
  const [dialogo, setDialogo] = useState<DialogoInicial | null>(null);
  const [ativo, setAtivo] = useState<CardData | null>(null);
  const [erro, setErro] = useState("");
  const [, start] = useTransition();

  // filtros
  const [q, setQ] = useState(""); const [fResp, setFResp] = useState(""); const [fPrio, setFPrio] = useState("");
  const [fCampos, setFCampos] = useState<Record<string, string>>({});
  const [painelFiltros, setPainelFiltros] = useState(false);

  const filtrados = useMemo(() => cards.filter((c) =>
    (!q || `${c.titulo} ${c.codigo}`.toLowerCase().includes(q.toLowerCase())) &&
    (!fResp || c.responsaveis.some((r) => r.id === fResp)) &&
    (!fPrio || c.prioridade === fPrio) &&
    Object.entries(fCampos).every(([id, v]) => !v || c.valores[id] === v)), [cards, q, fResp, fPrio, fCampos]);
  const visiveis = doNivel(filtrados, nivel);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const rotuloNovo = TIPO_INFO[nivel].nome;

  const salvarPref = (patch: Parameters<typeof salvarPreferenciaAction>[1]) => start(async () => { await salvarPreferenciaAction(p.boardId, patch); });

  function fimArraste(e: DragEndEvent) {
    setAtivo(null);
    if (!e.over || !p.podeEditar) return;
    const id = String(e.active.id); const alvo = String(e.over.id);
    let columnId: string; let posicao: number | undefined;
    if (alvo.startsWith("col:")) columnId = alvo.slice(4);
    else {
      const sobre = cards.find((c) => c.id === alvo.slice(5));
      if (!sobre) return;
      columnId = sobre.columnId;
      posicao = visiveis.filter((c) => c.columnId === columnId && c.id !== id).findIndex((c) => c.id === sobre.id);
    }
    const atual = cards.find((c) => c.id === id);
    if (!atual || (atual.columnId === columnId && posicao === undefined)) return;
    const antes = cards;
    setCards((cs) => cs.map((c) => (c.id === id ? { ...c, columnId, categoria: p.colunas.find((k) => k.id === columnId)?.categoria ?? c.categoria } : c)));
    start(async () => {
      const r = await moverCardAction(id, columnId, posicao);
      if (!r.ok) { setErro(r.erro); setCards(antes); } else router.refresh();
    });
  }

  function abrirCard(id: string) { const n = new URLSearchParams(sp.toString()); n.set("card", id); router.push(`${pathname}?${n}`, { scroll: false }); }
  function fecharCard() { const n = new URLSearchParams(sp.toString()); n.delete("card"); router.push(`${pathname}?${n}`, { scroll: false }); }
  const concluir = (id: string, v: boolean) => {
    const antes = cards;
    setCards((cs) => cs.map((c) => ({ ...c, filhos: c.filhos.map((f) => (f.id === id ? { ...f, concluido: v } : f)) })));
    start(async () => { const r = await concluirCardAction(id, v); if (!r.ok) { setErro(r.erro); setCards(antes); } router.refresh(); });
  };

  const adicionar = (c: CardData) => {
    const tipos: Record<string, TipoCard[]> = { EPIC: ["FEATURE"], FEATURE: ["USER_STORY"], USER_STORY: ["TASK", "BUG"] };
    setDialogo({ tipos: tipos[c.tipo] ?? [], parentId: c.id });
  };

  const chipsAtivos = [
    q && { k: "q", t: `Busca: ${q}`, limpar: () => setQ("") },
    fResp && { k: "r", t: `Responsável: ${p.pessoas.find((x) => x.id === fResp)?.nome}`, limpar: () => setFResp("") },
    fPrio && { k: "p", t: `Prioridade: ${fPrio}`, limpar: () => setFPrio("") },
    ...Object.entries(fCampos).filter(([, v]) => v).map(([id, v]) => ({ k: id, t: `${p.camposLista.find((c) => c.id === id)?.nome}: ${v}`, limpar: () => setFCampos((f) => ({ ...f, [id]: "" })) })),
  ].filter(Boolean) as { k: string; t: string; limpar: () => void }[];

  const prioridadeOpcoes = p.camposLista.find((c) => c.nome === "Prioridade")?.opcoes ?? ["Alta", "Média", "Baixa"];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">{p.boardNome}</h1>
        <NivelSelect valor={nivel} onChange={(n) => { setNivel(n); salvarPref({ nivelSelecionado: n }); }} />
        <div role="tablist" aria-label="Visão" className="flex rounded-lg bg-black/5 p-1 text-sm">
          {([["board", "Board", Rows3], ["lista", "Lista", LayoutList], ["gantt", "Gantt", GanttChart]] as const).map(([v, nome, Icone]) => (
            <button key={v} role="tab" aria-selected={visao === v} type="button" onClick={() => { setVisao(v); salvarPref({ visao: v }); }}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 ${visao === v ? "bg-white font-medium shadow-card" : "text-suave"}`}><Icone size={15} aria-hidden />{nome}</button>
          ))}
        </div>
        <Link href={`/boards/${p.boardId}/backlog`} className="btn"><ListTree size={16} aria-hidden />Ver como backlog</Link>
        <Link href={`/boards/${p.boardId}/configuracoes`} className="btn"><Settings size={16} aria-hidden />Personalizar</Link>
        {p.podeEditar && <button type="button" className="btn btn-primario" onClick={() => setDialogo({ tipos: visao === "lista" ? ["EPIC", "FEATURE", "USER_STORY", "TASK", "BUG"] : nivel === "USER_STORY" ? ["USER_STORY", "BUG"] : [nivel] })}><Plus size={16} aria-hidden />Novo {rotuloNovo}</button>}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" className="btn" aria-expanded={painelFiltros} onClick={() => setPainelFiltros((a) => !a)}><Filter size={16} aria-hidden />Filtros</button>
        <input type="search" aria-label="Buscar neste board" placeholder="Buscar neste board…" className="campo w-56" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Responsável" className="campo w-auto" value={fResp} onChange={(e) => setFResp(e.target.value)}>
          <option value="">Responsável: todos</option>{p.pessoas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
        <select aria-label="Prioridade" className="campo w-auto" value={fPrio} onChange={(e) => setFPrio(e.target.value)}>
          <option value="">Prioridade: todas</option>{prioridadeOpcoes.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <select aria-label="Mostrar filhos" className="campo w-auto" value={expandidoGlobal ? "exp" : "rec"}
          onChange={(e) => { const v = e.target.value === "exp"; setExpandidoGlobal(v); setAberto({}); salvarPref({ filhosExpandidos: v }); }}>
          <option value="exp">Mostrar filhos: expandidos</option><option value="rec">Mostrar filhos: recolhidos</option>
        </select>
        <span className="ml-auto flex items-center gap-1.5 text-sm text-suave"><TipoIcon tipo={nivel} />{DICA[nivel]}</span>
      </div>
      {painelFiltros && p.camposLista.length > 0 && (
        <div className="painel mb-4 flex flex-wrap gap-3 p-3">
          {p.camposLista.filter((c) => c.nome !== "Prioridade").map((c) => (
            <label key={c.id} className="text-sm">{c.nome}
              <select className="campo mt-1" value={fCampos[c.id] ?? ""} onChange={(e) => setFCampos((f) => ({ ...f, [c.id]: e.target.value }))}>
                <option value="">Todos</option>{c.opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
              </select></label>
          ))}
          {p.camposLista.filter((c) => c.nome !== "Prioridade").length === 0 && <p className="text-sm text-suave">Nenhum campo de lista para filtrar.</p>}
        </div>
      )}
      {chipsAtivos.length > 0 && (
        <ul className="mb-4 flex flex-wrap gap-2" aria-label="Filtros ativos">
          {chipsAtivos.map((c) => (
            <li key={c.k} className="flex items-center gap-1 rounded-full bg-teal-50 py-0.5 pl-3 pr-1 text-xs text-teal-900">{c.t}
              <button type="button" onClick={c.limpar} aria-label={`Remover filtro ${c.t}`} className="rounded-full p-1 hover:bg-teal-100"><X size={12} aria-hidden /></button></li>
          ))}
        </ul>
      )}
      {erro && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro} <button className="underline" onClick={() => setErro("")}>fechar</button></p>}

      {visao === "board" && (
        <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setAtivo(cards.find((c) => c.id === e.active.id) ?? null)} onDragEnd={fimArraste} onDragCancel={() => setAtivo(null)}>
          <div className="flex items-start gap-4 overflow-x-auto pb-6">
            {p.colunas.map((col) => {
              const lista = visiveis.filter((c) => c.columnId === col.id);
              return (
                <ColunaView key={col.id} coluna={col} qtd={lista.length}>
                  {lista.length === 0 && <p className="py-4 text-center text-xs text-suave">Sem cards</p>}
                  {lista.map((c) => (
                    <CardArrastavel key={c.id} card={c} desabilitado={!p.podeEditar} expandido={aberto[c.id] ?? expandidoGlobal}
                      onToggle={() => setAberto((a) => ({ ...a, [c.id]: !(a[c.id] ?? expandidoGlobal) }))}
                      onAbrir={abrirCard} onAdicionar={adicionar} onConcluir={concluir} podeEditar={p.podeEditar} mostrarPai={p.exibir.mostrarPai} mostrarProgresso={p.exibir.mostrarProgresso} />
                  ))}
                </ColunaView>
              );
            })}
          </div>
          <DragOverlay>{ativo && <div className="w-80 rotate-1 opacity-95"><CardView card={ativo} expandido={false} onToggle={() => {}} onAbrir={() => {}} onAdicionar={() => {}} onConcluir={() => {}} podeEditar={false} /></div>}</DragOverlay>
        </DndContext>
      )}

      {visao === "lista" && (
        <div className="painel overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Lista de cards</caption>
            <thead className="border-b border-borda text-left text-xs uppercase tracking-wide text-suave">
              <tr>{["ID", "Tipo", "Título", "Pai", "Status", "Responsável", "Campos"].map((h) => <th key={h} scope="col" className="px-4 py-3 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {filtrados.map((c) => (
                <tr key={c.id} className="border-b border-borda last:border-0 hover:bg-fundo">
                  <td className="px-4 py-2 text-suave">{c.codigo}</td>
                  <td className="px-4 py-2"><TipoChip tipo={c.tipo} /></td>
                  <td className="px-4 py-2"><button type="button" className="text-left font-medium hover:underline" onClick={() => abrirCard(c.id)}>{c.titulo}</button></td>
                  <td className="px-4 py-2 text-suave">{c.parent?.titulo ?? "—"}</td>
                  <td className="px-4 py-2">{p.colunas.find((k) => k.id === c.columnId)?.nome}</td>
                  <td className="px-4 py-2"><span className="flex -space-x-1">{c.responsaveis.map((r) => <Avatar key={r.id} nome={r.nome} cor={r.cor} tamanho={22} />)}</span></td>
                  <td className="px-4 py-2"><span className="flex flex-wrap gap-1">{c.chips.map((ch) => <Chip key={ch.id} chip={ch} />)}</span></td>
                </tr>
              ))}
              {filtrados.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-suave">Nenhum card encontrado.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {visao === "gantt" && <GanttView nos={p.gantt.nos} campoIniId={p.gantt.campoIniId} campoFimId={p.gantt.campoFimId} podeEditar={p.podeEditar} onAbrir={abrirCard} />}

      {dialogo && <NovoCardDialog boardId={p.boardId} inicial={dialogo} formularios={p.formularios} pessoas={p.pessoas}
        colunas={p.colunas} itens={p.itensLeves} onFechar={() => setDialogo(null)} />}
      {p.detalhe && <CardDetail {...p.detalhe} boardId={p.boardId} onFechar={fecharCard} onAbrir={abrirCard} onAdicionarFilho={(t, parentId) => setDialogo({ tipos: t, parentId })} />}
    </div>
  );
}
