"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { ChevronDown, ChevronRight, Plus, Rows3 } from "lucide-react";
import { TipoIcon } from "@/components/board/TipoIcon";
import { NovoCardDialog, type DialogoInicial, type ItemLeve, type ColunaLeve } from "@/components/board/NovoCardDialog";
import { Avatar } from "@/components/layout/Avatar";
import { atualizarCardAction } from "@/server/actions-itens";
import { podeSerPai } from "@/server/domain/hierarchy";
import type { Pessoa } from "@/lib/cardData";
import type { SecaoDoForm } from "@/lib/camposInfo";
import type { TipoCard } from "@prisma/client";

export type NoBacklog = {
  id: string; codigo: string; tipo: TipoCard; titulo: string; parentId: string | null; statusNome: string; categoria: string;
  resp: Pessoa | null; pontos: number | null; pct: number;
};

const ORDEM_NIVEL: Record<TipoCard, number> = { EPIC: 0, FEATURE: 1, USER_STORY: 2, TASK: 3, BUG: 3 };

function Linha({ no, nivel, aberto, temFilhos, onToggle, podeEditar, boardId }: {
  no: NoBacklog; nivel: number; aberto: boolean; temFilhos: boolean; onToggle: () => void; podeEditar: boolean; boardId: string;
}) {
  const drag = useDraggable({ id: no.id, disabled: !podeEditar });
  const drop = useDroppable({ id: `no:${no.id}` });
  const negrito = no.tipo === "EPIC" || no.tipo === "FEATURE";
  return (
    <li ref={(n) => { drag.setNodeRef(n); drop.setNodeRef(n); }}
      className={`grid grid-cols-[1fr_110px_36px_60px_130px] items-center gap-3 border-b border-borda px-4 py-2 text-sm ${drop.isOver ? "bg-teal-50" : ""} ${drag.isDragging ? "opacity-40" : ""}`}>
      <div className="flex min-w-0 items-center gap-2" style={{ paddingLeft: nivel * 22 }}>
        {temFilhos
          ? <button type="button" onClick={onToggle} aria-expanded={aberto} aria-label={`${aberto ? "Recolher" : "Expandir"} ${no.titulo}`} className="rounded p-0.5 hover:bg-gray-100">{aberto ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}</button>
          : <span className="w-5" />}
        <span {...drag.attributes} {...drag.listeners} className="flex cursor-grab items-center gap-2" aria-label={`Arrastar ${no.titulo}`}><TipoIcon tipo={no.tipo} tamanho={18} /></span>
        <span className="shrink-0 text-xs text-suave">{no.codigo}</span>
        <Link href={`/boards/${boardId}?card=${no.id}`} className={`truncate hover:underline ${negrito ? "font-semibold" : ""}`}>{no.titulo}</Link>
      </div>
      <span className="w-fit rounded-md bg-gray-100 px-2 py-0.5 text-xs">{no.statusNome}</span>
      {no.resp ? <Avatar nome={no.resp.nome} cor={no.resp.cor} tamanho={24} /> : <span />}
      <span className="text-xs text-suave">{no.pontos !== null ? `${no.pontos} pts` : ""}</span>
      <span className="flex items-center gap-2"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-valuenow={no.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso de ${no.titulo}`}><span className="block h-full bg-marca" style={{ width: `${no.pct}%` }} /></span><span className="w-9 text-right text-xs text-suave">{no.pct}%</span></span>
    </li>
  );
}

export function BacklogTree({ boardId, nos, podeEditar, formularios, pessoas, colunas, itensLeves }: {
  boardId: string; nos: NoBacklog[]; podeEditar: boolean; formularios: Record<TipoCard, SecaoDoForm[]>; pessoas: Pessoa[]; colunas: ColunaLeve[]; itensLeves: ItemLeve[];
}) {
  const router = useRouter(); const [, start] = useTransition();
  const filhosDe = useMemo(() => {
    const m = new Map<string | null, NoBacklog[]>();
    for (const n of nos) m.set(n.parentId, [...(m.get(n.parentId) ?? []), n]);
    return m;
  }, [nos]);
  const comFilhos = nos.filter((n) => filhosDe.has(n.id)).map((n) => n.id);
  const [aberto, setAberto] = useState<Set<string>>(new Set(nos.filter((n) => n.tipo === "EPIC" && filhosDe.has(n.id)).map((n) => n.id)));
  const [erro, setErro] = useState("");
  const [dialogo, setDialogo] = useState<DialogoInicial | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const nivelInicial = (n: "EPIC" | "FEATURE" | "USER_STORY") => {
    const lim = ORDEM_NIVEL[n];
    setAberto(new Set(nos.filter((x) => ORDEM_NIVEL[x.tipo] <= lim && filhosDe.has(x.id)).map((x) => x.id)));
  };
  const toggle = (id: string) => setAberto((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  function fim(e: DragEndEvent) {
    if (!e.over) return;
    const id = String(e.active.id); const alvoId = String(e.over.id).replace("no:", "");
    const no = nos.find((n) => n.id === id); const alvo = nos.find((n) => n.id === alvoId);
    if (!no || !alvo || no.parentId === alvo.id || no.id === alvo.id) return;
    if (!podeSerPai(no.tipo, alvo.tipo)) { setErro(`Um(a) ${no.tipo === "USER_STORY" ? "User Story" : no.tipo.toLowerCase()} não pode ficar dentro de ${alvo.codigo}: a hierarquia não permite.`); return; }
    setErro("");
    start(async () => { const r = await atualizarCardAction(id, { parentId: alvo.id }); if (!r.ok) setErro(r.erro); else { setAberto((s) => new Set(s).add(alvo.id)); router.refresh(); } });
  }

  function renderizar(pai: string | null, nivel: number): React.ReactNode[] {
    return (filhosDe.get(pai) ?? []).flatMap((n) => {
      const abre = aberto.has(n.id);
      return [
        <Linha key={n.id} no={n} nivel={nivel} aberto={abre} temFilhos={filhosDe.has(n.id)} onToggle={() => toggle(n.id)} podeEditar={podeEditar} boardId={boardId} />,
        ...(abre ? renderizar(n.id, nivel + 1) : []),
      ];
    });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Backlog</h1>
        <button type="button" className="btn" onClick={() => setAberto(new Set(comFilhos))}>Expandir tudo</button>
        <button type="button" className="btn" onClick={() => setAberto(new Set())}>Recolher tudo</button>
        <select aria-label="Nível inicial" className="campo w-auto" defaultValue="EPIC" onChange={(e) => nivelInicial(e.target.value as "EPIC" | "FEATURE" | "USER_STORY")}>
          <option value="EPIC">Nível inicial: Epics</option><option value="FEATURE">Nível inicial: Features</option><option value="USER_STORY">Nível inicial: User Stories</option></select>
        <Link href={`/boards/${boardId}`} className="btn"><Rows3 size={16} aria-hidden />Ver como board</Link>
        {podeEditar && <button type="button" className="btn btn-primario" onClick={() => setDialogo({ tipos: ["EPIC", "FEATURE", "USER_STORY", "TASK", "BUG"] })}><Plus size={16} aria-hidden />Novo item</button>}
      </div>
      {erro && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}
      <DndContext sensors={sensors} onDragEnd={fim}>
        <div className="painel overflow-hidden">
          <div className="grid grid-cols-[1fr_110px_36px_60px_130px] gap-3 border-b border-borda bg-fundo px-4 py-2 text-xs font-medium uppercase tracking-wide text-suave">
            <span>Item</span><span>Status</span><span /><span>Pontos</span><span>Progresso</span></div>
          <ul>{renderizar(null, 0)}</ul>
          {nos.length === 0 && <p className="p-10 text-center text-suave">Nenhum item ainda. Clique em &ldquo;+ Novo item&rdquo;.</p>}
        </div>
      </DndContext>
      <p className="mt-3 text-xs text-suave">Dica: arraste um item sobre outro para mudar o vínculo (só quando a hierarquia permite).</p>
      {dialogo && <NovoCardDialog boardId={boardId} inicial={dialogo} formularios={formularios} pessoas={pessoas} colunas={colunas} itens={itensLeves} onFechar={() => setDialogo(null)} />}
    </div>
  );
}
