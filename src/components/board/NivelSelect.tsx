"use client";
import { useRef, useState, useEffect } from "react";
import { Check, ChevronDown } from "lucide-react";
import { TipoIcon } from "./TipoIcon";
import { TIPO_INFO } from "@/lib/tipos";

export type Nivel = "EPIC" | "FEATURE" | "USER_STORY";
export const NIVEIS: { tipo: Nivel; descricao: string }[] = [
  { tipo: "EPIC", descricao: "Iniciativas grandes, várias sprints" },
  { tipo: "FEATURE", descricao: "Entregas que compõem um Epic" },
  { tipo: "USER_STORY", descricao: "Itens da sprint · Tasks e Bugs dentro" },
];

export function NivelSelect({ valor, onChange }: { valor: Nivel; onChange: (n: Nivel) => void }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, []);
  return (
    <div ref={ref} className="relative">
      <button type="button" className="btn" aria-haspopup="listbox" aria-expanded={aberto} aria-label="Nível do board" onClick={() => setAberto((a) => !a)}>
        <TipoIcon tipo={valor} tamanho={20} />{TIPO_INFO[valor].plural}<ChevronDown size={16} aria-hidden />
      </button>
      {aberto && (
        <div role="listbox" aria-label="Nível do board" className="painel absolute left-0 top-full z-30 mt-2 w-80 p-2">
          <p className="px-3 py-2 text-xs font-medium uppercase tracking-wider text-suave">Nível do board</p>
          {NIVEIS.map((n) => (
            <button key={n.tipo} role="option" aria-selected={n.tipo === valor} type="button"
              onClick={() => { onChange(n.tipo); setAberto(false); }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-fundo ${n.tipo === valor ? "bg-fundo" : ""}`}>
              <TipoIcon tipo={n.tipo} tamanho={28} />
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{TIPO_INFO[n.tipo].plural}</span><span className="block text-xs text-suave">{n.descricao}</span></span>
              {n.tipo === valor && <Check size={16} className="text-marca" aria-label="Selecionado" />}
            </button>
          ))}
          <p className="mt-1 flex items-center gap-2 border-t border-borda px-3 py-2 text-xs text-suave"><TipoIcon tipo="TASK" tamanho={16} /><TipoIcon tipo="BUG" tamanho={16} />Tasks e Bugs aparecem como filhos do card</p>
        </div>
      )}
    </div>
  );
}
