"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CardView } from "./CardView";
import { TIPOS_DADO, type SecaoDoForm } from "@/lib/camposInfo";
import { TIPO_INFO } from "@/lib/tipos";
import { visibilidadeCampoAction, configBoardAction } from "@/server/actions-itens";
import type { CardData, Chip } from "@/lib/cardData";
import type { TipoCard } from "@prisma/client";

function Sw({ ligado, onChange, rotulo, desabilitado }: { ligado: boolean; onChange: (v: boolean) => void; rotulo: string; desabilitado?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo} disabled={desabilitado} onClick={() => onChange(!ligado)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 ${ligado ? "bg-marca" : "bg-gray-300"}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${ligado ? "left-[18px]" : "left-0.5"}`} /></button>
  );
}

const AMOSTRA: Record<string, string> = { prioridade: "Alta", story_points: "5 pts" };

export function CamposDoBoardEditor({ boardId, tipo, secoes, exibir, podeEditar }: {
  boardId: string; tipo: TipoCard; secoes: SecaoDoForm[]; exibir: { mostrarPai: boolean; mostrarProgresso: boolean }; podeEditar: boolean;
}) {
  const router = useRouter(); const [, start] = useTransition(); const [erro, setErro] = useState("");
  const rodar = (fn: () => Promise<{ ok: boolean }>) => start(async () => { const r = await fn() as { ok: boolean; erro?: string }; if (!r.ok) setErro(r.erro ?? "Erro"); else { setErro(""); router.refresh(); } });
  const campos = secoes.flatMap((s) => s.campos);

  const chips: Chip[] = campos.filter((c) => c.visivelNoCard && c.visivelNoFormulario && c.chaveSistema !== "status" && c.chaveSistema !== "responsavel")
    .map((c) => ({ id: c.id, nome: c.nome, texto: AMOSTRA[c.chaveSistema ?? ""] ?? c.nome, tom: c.chaveSistema === "prioridade" ? "alta" : "neutro" }));
  const filhoTipo: TipoCard = tipo === "EPIC" ? "FEATURE" : tipo === "FEATURE" ? "USER_STORY" : "TASK";
  const amostra: CardData = {
    id: "x", codigo: "ABC-1", numero: 1, tipo, titulo: "Exemplo de card", columnId: "", categoria: "EM_PROGRESSO", pct: 50, prioridade: null, valores: {},
    parent: tipo === "EPIC" ? null : { id: "p", codigo: "ABC-0", tipo: tipo === "FEATURE" ? "EPIC" : tipo === "USER_STORY" ? "FEATURE" : "USER_STORY", titulo: "Item pai" },
    responsaveis: [{ id: "u", nome: "Maria Souza", cor: "#0F766E" }], chips,
    filhos: tipo === "TASK" || tipo === "BUG" ? [] : [{ id: "f1", codigo: "ABC-2", tipo: filhoTipo, titulo: "Filho concluído", concluido: true, statusNome: "Concluído", resp: null }, { id: "f2", codigo: "ABC-3", tipo: filhoTipo, titulo: "Filho pendente", concluido: false, statusNome: "A fazer", resp: null }],
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}
        <section className="painel p-5" aria-labelledby="exibir"><h3 id="exibir" className="mb-3 font-semibold">Informações do card</h3>
          <ul className="space-y-3 text-sm">
            <li className="flex items-center gap-3"><span className="flex-1">Item pai</span><Sw rotulo="Mostrar item pai no card" ligado={exibir.mostrarPai} desabilitado={!podeEditar} onChange={(v) => rodar(() => configBoardAction(boardId, { mostrarPai: v }))} /></li>
            <li className="flex items-center gap-3"><span className="flex-1">Progresso dos filhos</span><Sw rotulo="Mostrar progresso dos filhos no card" ligado={exibir.mostrarProgresso} desabilitado={!podeEditar} onChange={(v) => rodar(() => configBoardAction(boardId, { mostrarProgresso: v }))} /></li>
          </ul></section>
        <section className="painel p-5" aria-labelledby="campos-card"><h3 id="campos-card" className="mb-1 font-semibold">Campos do {TIPO_INFO[tipo].nome}</h3>
          <p className="mb-3 text-xs text-suave">Aplica-se somente a este board. O administrador define quais campos existem em cada tipo.</p>
          <ul className="divide-y divide-borda text-sm">{campos.map((c) => (
            <li key={c.id} className="flex items-center gap-4 py-2">
              <span className="flex-1"><span className="font-medium">{c.nome}</span> <span className="text-xs text-suave">{TIPOS_DADO[c.tipoDado]}{c.isSystemDefault ? " · padrão do sistema" : ""}</span></span>
              <label className="flex items-center gap-2 text-xs">Formulário<Sw rotulo={`Mostrar ${c.nome} no formulário`} ligado={c.visivelNoFormulario} desabilitado={!podeEditar || c.chaveSistema === "status"}
                onChange={(v) => rodar(() => visibilidadeCampoAction(boardId, c.id, tipo, { visivelNoFormulario: v }))} /></label>
              <label className="flex items-center gap-2 text-xs">No card<Sw rotulo={`Mostrar ${c.nome} no card`} ligado={c.visivelNoCard} desabilitado={!podeEditar || c.chaveSistema === "status" || c.chaveSistema === "responsavel"}
                onChange={(v) => rodar(() => visibilidadeCampoAction(boardId, c.id, tipo, { visivelNoCard: v }))} /></label>
            </li>))}</ul></section>
      </div>
      <aside aria-label="Pré-visualização do card" className="lg:sticky lg:top-0 lg:self-start">
        <h3 className="mb-2 text-sm font-semibold">Pré-visualização</h3>
        <CardView card={amostra} expandido={false} onToggle={() => {}} onAbrir={() => {}} onAdicionar={() => {}} onConcluir={() => {}} podeEditar={false} mostrarPai={exibir.mostrarPai} mostrarProgresso={exibir.mostrarProgresso} />
      </aside>
    </div>
  );
}
