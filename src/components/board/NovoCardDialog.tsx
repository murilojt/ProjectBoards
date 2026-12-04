"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";
import { criarCardAction } from "@/server/actions-itens";
import { CampoInput, ResponsaveisInput } from "@/components/fields/CampoInput";
import { TIPO_INFO } from "@/lib/tipos";
import { PAIS_PERMITIDOS } from "@/server/domain/hierarchy";
import type { SecaoDoForm } from "@/server/services/fields";
import type { Pessoa } from "@/lib/cardData";
import type { TipoCard } from "@prisma/client";
import { useRouter } from "next/navigation";

export type ItemLeve = { id: string; codigo: string; tipo: TipoCard; titulo: string };
export type ColunaLeve = { id: string; nome: string; cor: string };

export type DialogoInicial = { tipos: TipoCard[]; parentId?: string | null; columnId?: string };

export function NovoCardDialog({
  boardId, inicial, formularios, pessoas, colunas, itens, onFechar,
}: {
  boardId: string; inicial: DialogoInicial; formularios: Record<TipoCard, SecaoDoForm[]>; pessoas: Pessoa[];
  colunas: ColunaLeve[]; itens: ItemLeve[]; onFechar: () => void;
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState<TipoCard>(inicial.tipos[0]!);
  const [titulo, setTitulo] = useState("");
  const [parentId, setParentId] = useState<string>(inicial.parentId ?? "");
  const [columnId, setColumnId] = useState(inicial.columnId ?? colunas[0]?.id ?? "");
  const [resp, setResp] = useState<string[]>([]);
  const [campos, setCampos] = useState<Record<string, unknown>>({});
  const [erro, setErro] = useState("");
  const [pendente, start] = useTransition();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);

  const candidatos = itens.filter((i) => PAIS_PERMITIDOS[tipo].includes(i.tipo));
  const camposForm = formularios[tipo].flatMap((s) => s.campos).filter((c) => c.visivelNoFormulario && c.chaveSistema !== "status");

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await criarCardAction(boardId, { tipo, titulo, parentId: parentId || null, columnId, responsaveis: resp, campos });
      if (!r.ok) { setErro(r.erro); return; }
      onFechar(); router.refresh();
    });
  }

  return (
    <dialog ref={ref} onClose={onFechar} aria-labelledby="novo-titulo" className="w-full max-w-xl rounded-xl p-0 shadow-xl backdrop:bg-black/40">
      <form onSubmit={salvar} className="max-h-[85vh] space-y-4 overflow-y-auto p-6">
        <div className="flex items-center">
          <h2 id="novo-titulo" className="text-lg font-semibold">Novo {TIPO_INFO[tipo].nome}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="btn ml-auto px-2"><X size={16} aria-hidden /></button>
        </div>
        {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}
        {inicial.tipos.length > 1 && (
          <div><label htmlFor="n-tipo" className="rotulo">Tipo</label>
            <select id="n-tipo" className="campo" value={tipo} onChange={(e) => { setTipo(e.target.value as TipoCard); setCampos({}); }}>
              {inicial.tipos.map((t) => <option key={t} value={t}>{TIPO_INFO[t].nome}</option>)}
            </select></div>
        )}
        <div><label htmlFor="n-titulo" className="rotulo">Título *</label>
          <input id="n-titulo" autoFocus className="campo" value={titulo} onChange={(e) => setTitulo(e.target.value)} required /></div>
        {PAIS_PERMITIDOS[tipo].length > 0 && (
          <div><label htmlFor="n-pai" className="rotulo">Item pai ({TIPO_INFO[PAIS_PERMITIDOS[tipo][0]!].nome})</label>
            <select id="n-pai" className="campo" value={parentId} onChange={(e) => setParentId(e.target.value)}>
              <option value="">Sem pai</option>{candidatos.map((i) => <option key={i.id} value={i.id}>{i.codigo} {i.titulo}</option>)}
            </select></div>
        )}
        <div><label htmlFor="n-col" className="rotulo">Status</label>
          <select id="n-col" className="campo" value={columnId} onChange={(e) => setColumnId(e.target.value)}>{colunas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
        {camposForm.map((c) => (
          <div key={c.id}>
            <label htmlFor={`n-${c.id}`} className="rotulo">{c.nome}{c.obrigatorio && <span className="text-bug"> *</span>}</label>
            {c.chaveSistema === "responsavel"
              ? <ResponsaveisInput valor={resp} onChange={setResp} pessoas={pessoas} />
              : <CampoInput id={`n-${c.id}`} campo={c} valor={campos[c.id]} onChange={(v) => setCampos((p) => ({ ...p, [c.id]: v }))} pessoas={pessoas} itens={itens} />}
          </div>
        ))}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn" onClick={onFechar}>Cancelar</button>
          <button type="submit" disabled={pendente} className="btn btn-primario">Criar {TIPO_INFO[tipo].nome}</button>
        </div>
      </form>
    </dialog>
  );
}
