"use client";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Avatar } from "@/components/layout/Avatar";
import { TipoChip, TipoIcon } from "./TipoIcon";
import { Chip } from "./Chip";
import { TIPO_INFO } from "@/lib/tipos";
import type { CardData } from "@/lib/cardData";
import type { TipoCard } from "@prisma/client";

const FILHOS_POR_NIVEL: Record<string, TipoCard[]> = { EPIC: ["FEATURE"], FEATURE: ["USER_STORY"], USER_STORY: ["TASK", "BUG"] };
const ROTULO_ADD: Record<string, string> = { EPIC: "Adicionar Feature", FEATURE: "Adicionar User Story", USER_STORY: "Adicionar Task / Bug" };

export function CardView({
  card, expandido, onToggle, onAbrir, onAdicionar, onConcluir, podeEditar, mostrarPai = true, mostrarProgresso = true,
}: {
  card: CardData; expandido: boolean; onToggle: () => void; onAbrir: (id: string) => void;
  onAdicionar: (c: CardData) => void; onConcluir: (id: string, v: boolean) => void; podeEditar: boolean; mostrarPai?: boolean; mostrarProgresso?: boolean;
}) {
  const tiposFilho = FILHOS_POR_NIVEL[card.tipo] ?? [];
  const cor = TIPO_INFO[card.tipo].cor;
  return (
    <article className="painel overflow-hidden" style={{ borderTop: `3px solid ${cor}` }}>
      <div className="space-y-2 p-3">
        <div className="flex items-center gap-2">
          <TipoChip tipo={card.tipo} />
          <span className="text-xs text-suave">{card.codigo}</span>
          <span className="ml-auto flex -space-x-2">{card.responsaveis.map((r) => <Avatar key={r.id} nome={r.nome} cor={r.cor} tamanho={24} />)}</span>
        </div>
        <button type="button" onClick={() => onAbrir(card.id)} className="block w-full text-left text-[15px] font-semibold leading-snug hover:underline">{card.titulo}</button>
        {mostrarPai && card.parent && (
          <p className="flex items-center gap-1.5 text-xs text-suave"><TipoIcon tipo={card.parent.tipo} tamanho={14} /><span className="truncate">{card.parent.titulo}</span></p>
        )}
        {card.chips.length > 0 && <div className="flex flex-wrap gap-1.5">{card.chips.map((c) => <Chip key={c.id} chip={c} />)}</div>}
        {mostrarProgresso && tiposFilho.length > 0 && card.filhos.length > 0 && (
          <div className="h-1 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-label="Progresso dos filhos" aria-valuenow={card.pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-marca" style={{ width: `${card.pct}%` }} /></div>
        )}
        {tiposFilho.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {tiposFilho.map((tf) => {
              const lista = card.filhos.filter((f) => f.tipo === tf);
              return (
                <button key={tf} type="button" onClick={onToggle} aria-expanded={expandido} aria-label={`${TIPO_INFO[tf].plural}: ${lista.filter((f) => f.concluido).length} de ${lista.length} concluídos`}
                  className="inline-flex items-center gap-1.5 rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium hover:bg-gray-200">
                  <TipoIcon tipo={tf} tamanho={14} />{lista.filter((f) => f.concluido).length}/{lista.length}
                  {lista.length > 0 && (expandido ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />)}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {tiposFilho.length > 0 && expandido && (
        <div className="space-y-1 border-t border-dashed border-borda px-3 pb-3 pt-2">
          {podeEditar && (
            <button type="button" onClick={() => onAdicionar(card)} className="btn mb-1 px-2 py-1 text-xs"><Plus size={14} aria-hidden />{ROTULO_ADD[card.tipo]}</button>
          )}
          <ul>
            {card.filhos.map((f) => (
              <li key={f.id} className="flex items-center gap-2 py-1">
                <input type="checkbox" checked={f.concluido} disabled={!podeEditar} onChange={(e) => onConcluir(f.id, e.target.checked)}
                  aria-label={`Concluir ${f.titulo}`} className="h-4 w-4 shrink-0 accent-marca" />
                <TipoIcon tipo={f.tipo} tamanho={16} />
                {f.resp && <Avatar nome={f.resp.nome} cor={f.resp.cor} tamanho={20} />}
                <button type="button" onClick={() => onAbrir(f.id)} title={f.titulo}
                  className={`min-w-0 flex-1 truncate text-left text-sm underline decoration-gray-300 underline-offset-2 hover:decoration-current ${f.concluido ? "text-suave line-through" : ""}`}>
                  {f.titulo}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
