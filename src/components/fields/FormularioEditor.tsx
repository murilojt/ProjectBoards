"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Trash2 } from "lucide-react";
import { TIPOS_DADO, type SecaoDoForm, type CampoDoForm } from "@/lib/camposInfo";
import { definirCampoNoTipoAction, organizarSecaoAction, criarSecaoAction, excluirCampoAction } from "@/server/actions-campos";
import { BotaoNovoCampo } from "./CampoPanel";
import { TIPO_INFO } from "@/lib/tipos";
import type { TipoCard } from "@prisma/client";

function Interruptor({ ligado, onChange, rotulo }: { ligado: boolean; onChange: (v: boolean) => void; rotulo: string }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo} onClick={() => onChange(!ligado)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${ligado ? "bg-marca" : "bg-gray-300"}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${ligado ? "left-[18px]" : "left-0.5"}`} /></button>
  );
}

function Linha({ campo, ehAdmin, tipo, secoes, secaoId, onToggle, onExcluir, onMover }: {
  campo: CampoDoForm; ehAdmin: boolean; tipo: TipoCard; secoes: SecaoDoForm[]; secaoId: string;
  onToggle: (patch: { ativo?: boolean; obrigatorio?: boolean }) => void; onExcluir: () => void; onMover: (secaoId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: campo.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-3 rounded-lg border border-borda bg-white px-3 py-2 ${campo.ativo ? "" : "opacity-50"}`}>
      <button type="button" aria-label={`Arrastar ${campo.nome}`} className="cursor-grab text-suave" {...attributes} {...listeners}><GripVertical size={16} aria-hidden /></button>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{campo.nome}</span>
      <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs">{TIPOS_DADO[campo.tipoDado]}</span>
      <select aria-label={`Seção de ${campo.nome}`} className="campo w-auto py-1 text-xs" value={secaoId} onChange={(e) => onMover(e.target.value)}>
        {secoes.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select>
      <label className="flex items-center gap-1.5 text-xs">Visível<Interruptor ligado={campo.ativo} onChange={(v) => onToggle({ ativo: v })} rotulo={`Visível: ${campo.nome}`} /></label>
      <label className="flex items-center gap-1.5 text-xs">Obrigatório<Interruptor ligado={campo.obrigatorio} onChange={(v) => onToggle({ obrigatorio: v })} rotulo={`Obrigatório: ${campo.nome}`} /></label>
      {ehAdmin && !campo.chaveSistema && <button type="button" aria-label={`Excluir campo ${campo.nome}`} className="btn px-2 text-bug" onClick={onExcluir}><Trash2 size={14} aria-hidden /></button>}
      <span className="sr-only">{tipo}</span>
    </li>
  );
}

export function FormularioEditor({ tipo, secoes, existentes, ehAdmin }: { tipo: TipoCard; secoes: SecaoDoForm[]; existentes: { id: string; nome: string }[]; ehAdmin: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [erro, setErro] = useState("");
  const [nova, setNova] = useState("");
  const [excluindo, setExcluindo] = useState<CampoDoForm | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const rodar = (fn: () => Promise<{ ok: boolean; erro?: string }>) => start(async () => { const r = await fn(); if (!r.ok) setErro((r as { erro: string }).erro); else { setErro(""); router.refresh(); } });

  function fim(secao: SecaoDoForm, e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = secao.campos.map((c) => c.id);
    const novo = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
    rodar(() => organizarSecaoAction(tipo, secao.id, novo));
  }
  function mover(c: CampoDoForm, de: SecaoDoForm, para: string) {
    const destino = secoes.find((s) => s.id === para)!;
    rodar(() => organizarSecaoAction(tipo, para, [...destino.campos.map((x) => x.id), c.id]));
    void de;
  }

  const total = secoes.flatMap((s) => s.campos).length;
  const ativos = secoes.map((s) => ({ ...s, campos: s.campos.filter((c) => c.ativo) })).filter((s) => s.campos.length > 0);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">Campos do {TIPO_INFO[tipo].nome}</h2><span className="text-sm text-suave">{total} campos</span>
          {ehAdmin && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">Modo administrador</span>}
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (nova.trim()) { rodar(() => criarSecaoAction(tipo, nova)); setNova(""); } }}>
              <input aria-label="Nome da nova seção" placeholder="Nova seção" className="campo w-32 py-1.5" value={nova} onChange={(e) => setNova(e.target.value)} /><button className="btn">+ Seção</button></form>
            {existentes.length > 0 && (
              <select aria-label="Adicionar campo existente" className="campo w-auto py-1.5" value="" onChange={(e) => e.target.value && rodar(() => definirCampoNoTipoAction(e.target.value, tipo, { ativo: true }))}>
                <option value="">+ Campo existente</option>{existentes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>)}
            {ehAdmin && <BotaoNovoCampo tipoInicial={tipo} rotulo="+ Criar campo" />}
          </span>
        </div>
        {erro && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}
        <div className="space-y-6">
          {secoes.map((s) => (
            <section key={s.id} aria-label={s.nome}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-suave">{s.nome}{s.isSystem && <span className="ml-2 font-normal normal-case"> · aparecem automaticamente em todos os boards</span>}</h3>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => fim(s, e)}>
                <SortableContext items={s.campos.map((c) => c.id)} strategy={verticalListSortingStrategy}>
                  <ul className="space-y-2">{s.campos.map((c) => (
                    <Linha key={c.id} campo={c} ehAdmin={ehAdmin} tipo={tipo} secoes={secoes} secaoId={s.id}
                      onToggle={(patch) => rodar(() => definirCampoNoTipoAction(c.id, tipo, patch))} onExcluir={() => setExcluindo(c)} onMover={(p) => mover(c, s, p)} />))}</ul>
                </SortableContext>
              </DndContext>
            </section>))}
          <p className="rounded-lg border-2 border-dashed border-borda p-4 text-center text-sm text-suave">Arraste um campo aqui ou clique em + Campo existente</p>
        </div>
        {excluindo && (
          <div role="alertdialog" aria-label="Confirmar exclusão" className="painel fixed bottom-8 left-1/2 z-40 w-96 -translate-x-1/2 space-y-3 p-5 text-sm">
            <p>Excluir o campo &lsquo;{excluindo.nome}&rsquo;? Ele será removido de todos os boards e os valores já preenchidos nos cards serão apagados.</p>
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setExcluindo(null)}>Cancelar</button>
              <button type="button" className="btn btn-perigo" onClick={() => { const id = excluindo.id; setExcluindo(null); rodar(() => excluirCampoAction(id)); }}>Excluir campo</button></div>
          </div>)}
      </div>

      <aside aria-label="Pré-visualização do card" className="lg:sticky lg:top-0 lg:self-start">
        <h3 className="mb-2 text-sm font-semibold">Pré-visualização</h3>
        <div className="painel overflow-hidden" style={{ borderTop: `3px solid ${TIPO_INFO[tipo].cor}` }}>
          <div className="space-y-3 p-4">
            <p className="font-semibold">{TIPO_INFO[tipo].nome} · título do card</p>
            {ativos.map((s) => (
              <div key={s.id}><p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-suave">{s.nome}</p>
                <ul className="space-y-1.5">{s.campos.map((c) => (
                  <li key={c.id} className="flex items-center justify-between rounded-md bg-fundo px-2 py-1.5 text-xs"><span>{c.nome}{c.obrigatorio && <span className="text-bug"> *</span>}</span><span className="text-suave">{TIPOS_DADO[c.tipoDado]}</span></li>))}</ul></div>))}
          </div>
        </div>
      </aside>
    </div>
  );
}
