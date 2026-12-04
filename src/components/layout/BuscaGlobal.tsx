"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { TipoIcon } from "@/components/board/TipoIcon";
import { t } from "@/i18n/pt-BR";
import type { TipoCard } from "@prisma/client";

type Res = { cards: { id: string; boardId: string; codigo: string; titulo: string; tipo: TipoCard; board: string }[]; boards: { id: string; nome: string }[]; campos: { id: string; nome: string }[] };

export function BuscaGlobal() {
  const [q, setQ] = useState(""); const [res, setRes] = useState<Res | null>(null); const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (q.trim().length < 2) { setRes(null); return; }
    const ctl = new AbortController();
    const h = setTimeout(async () => { try { setRes(await (await fetch(`/api/busca?q=${encodeURIComponent(q)}`, { signal: ctl.signal })).json()); setAberto(true); } catch { /* cancelado */ } }, 250);
    return () => { clearTimeout(h); ctl.abort(); };
  }, [q]);
  useEffect(() => { const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); }; document.addEventListener("mousedown", f); return () => document.removeEventListener("mousedown", f); }, []);
  const vazio = res && !res.cards.length && !res.boards.length && !res.campos.length;
  return (
    <div ref={ref} className="relative w-96">
      <Search size={16} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-suave" />
      <input type="search" aria-label="Busca global" placeholder={t.buscar} className="campo pl-9" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => res && setAberto(true)} onKeyDown={(e) => e.key === "Escape" && setAberto(false)} />
      {aberto && res && (
        <div className="painel absolute right-0 top-full z-40 mt-2 max-h-96 w-full overflow-y-auto p-2 text-sm">
          {vazio && <p className="p-3 text-suave">Nada encontrado.</p>}
          {res.cards.length > 0 && <p className="px-2 pt-1 text-xs font-medium uppercase text-suave">Cards</p>}
          {res.cards.map((c) => (<Link key={c.id} href={`/boards/${c.boardId}?card=${c.id}`} onClick={() => setAberto(false)} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-fundo"><TipoIcon tipo={c.tipo} /><span className="text-xs text-suave">{c.codigo}</span><span className="truncate">{c.titulo}</span></Link>))}
          {res.boards.length > 0 && <p className="px-2 pt-2 text-xs font-medium uppercase text-suave">Boards</p>}
          {res.boards.map((b) => (<Link key={b.id} href={`/boards/${b.id}`} onClick={() => setAberto(false)} className="block rounded-lg px-2 py-1.5 hover:bg-fundo">{b.nome}</Link>))}
          {res.campos.length > 0 && <p className="px-2 pt-2 text-xs font-medium uppercase text-suave">Campos</p>}
          {res.campos.map((c) => (<Link key={c.id} href="/admin/campos" onClick={() => setAberto(false)} className="block rounded-lg px-2 py-1.5 hover:bg-fundo">{c.nome}</Link>))}
        </div>)}
    </div>
  );
}
