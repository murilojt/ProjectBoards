"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Link2, Paperclip, Plus, Trash2, X } from "lucide-react";
import { Avatar } from "@/components/layout/Avatar";
import { TipoChip, TipoIcon } from "@/components/board/TipoIcon";
import { CampoInput, ResponsaveisInput } from "@/components/fields/CampoInput";
import { anexarAction, atualizarCardAction, comentarAction, excluirCardAction, moverCardAction } from "@/server/actions-itens";
import { calcularFormula, valorLegivel, type FilhoData, type Pessoa } from "@/lib/cardData";
import { TIPOS_DADO, type SecaoDoForm } from "@/lib/camposInfo";
import type { TipoCard } from "@prisma/client";

export type DetalheProps = {
  id: string; codigo: string; tipo: TipoCard; titulo: string; descricao: string; columnId: string; columnNome: string;
  boardNome: string; podeEditar: boolean; ehAdmin: boolean;
  trilha: { id: string; codigo: string; tipo: TipoCard; titulo: string }[];
  filhos: FilhoData[]; pct: number; concluidos: number;
  responsaveis: string[]; valores: Record<string, unknown>;
  form: SecaoDoForm[]; pessoas: Pessoa[]; colunas: { id: string; nome: string; cor: string }[];
  itensLeves: { id: string; codigo: string; titulo: string }[];
  criadoPor: string; criadoEm: string; atualizadoHa: string;
  comentarios: { id: string; autor: string; cor: string; texto: string; quando: string }[];
  historico: { id: string; autor: string; acao: string; detalhe: string; quando: string }[];
  anexos: { id: string; nome: string; tamanho: string; autor: string; quando: string }[];
};

export function CardDetail(p: DetalheProps & { boardId: string; onFechar: () => void; onAbrir: (id: string) => void; onAdicionarFilho: (t: TipoCard[], parentId: string) => void }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [titulo, setTitulo] = useState(p.titulo);
  const [descricao, setDescricao] = useState(p.descricao);
  const [valores, setValores] = useState(p.valores);
  const [resp, setResp] = useState(p.responsaveis);
  const [aba, setAba] = useState<"com" | "hist" | "anx">("com");
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [confirmaExcluir, setConfirmaExcluir] = useState(false);
  const [, start] = useTransition();
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => { setTitulo(p.titulo); setDescricao(p.descricao); setValores(p.valores); setResp(p.responsaveis); }, [p.id, p.titulo, p.descricao, p.valores, p.responsaveis]);

  const campos = p.form.flatMap((s) => s.campos);
  const tiposFilho: TipoCard[] = p.tipo === "EPIC" ? ["FEATURE"] : p.tipo === "FEATURE" ? ["USER_STORY"] : p.tipo === "USER_STORY" ? ["TASK", "BUG"] : [];

  function salvar(patch: Record<string, unknown>) {
    start(async () => { const r = await atualizarCardAction(p.id, patch); if (!r.ok) setErro(r.erro); else { setErro(""); router.refresh(); } });
  }
  const salvarCampo = (id: string, v: unknown) => salvar({ campos: { [id]: v } });

  function enviarComentario(e: React.FormEvent) {
    e.preventDefault();
    start(async () => { const r = await comentarAction(p.id, texto); if (!r.ok) setErro(r.erro); else { setTexto(""); router.refresh(); } });
  }
  function anexar(e: React.ChangeEvent<HTMLInputElement>) {
    const f = new FormData(); const a = e.target.files?.[0]; if (!a) return; f.set("arquivo", a);
    start(async () => { const r = await anexarAction(p.id, f); if (!r.ok) setErro(r.erro); else router.refresh(); });
    e.target.value = "";
  }
  function excluir(modo: "filhos" | "desvincular") {
    start(async () => { const r = await excluirCardAction(p.id, modo); if (!r.ok) setErro(r.erro); else { p.onFechar(); router.refresh(); } });
  }

  return (
    <dialog ref={ref} onClose={p.onFechar} aria-labelledby="det-titulo" className="h-[88vh] w-full max-w-6xl overflow-hidden rounded-2xl p-0 shadow-xl backdrop:bg-black/40">
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-3 border-b border-borda px-6 py-4">
          <TipoChip tipo={p.tipo} /><span className="text-sm font-medium">{p.codigo}</span><span className="text-sm text-suave">· {p.boardNome}</span>
          <button type="button" className="btn ml-auto" onClick={() => navigator.clipboard?.writeText(`${location.origin}${location.pathname}?card=${p.id}`)}><Link2 size={14} aria-hidden />Compartilhar</button>
          <button type="button" className="btn px-2" aria-label="Fechar" onClick={p.onFechar}><X size={16} aria-hidden /></button>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-[1fr_340px]">
          <div className="min-h-0 space-y-6 overflow-y-auto p-6">
            {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}
            {p.trilha.length > 0 && (
              <nav aria-label="Hierarquia" className="flex flex-wrap items-center gap-1 text-sm text-suave">
                {p.trilha.map((t) => (<span key={t.id} className="flex items-center gap-1"><TipoIcon tipo={t.tipo} tamanho={16} />
                  <button type="button" className="hover:underline" onClick={() => p.onAbrir(t.id)}>{t.codigo} {t.titulo}</button><span aria-hidden>›</span></span>))}
                <span className="flex items-center gap-1 font-medium text-texto"><TipoIcon tipo={p.tipo} tamanho={16} />{p.codigo}</span>
              </nav>
            )}
            <div>
              <label htmlFor="det-titulo" className="sr-only">Título</label>
              <input id="det-titulo" value={titulo} disabled={!p.podeEditar} onChange={(e) => setTitulo(e.target.value)}
                onBlur={() => titulo.trim() && titulo !== p.titulo && salvar({ titulo })}
                className="w-full rounded-lg border border-transparent px-2 py-1 text-2xl font-semibold hover:border-borda focus:border-marca" />
            </div>
            <div>
              <label htmlFor="det-desc" className="rotulo">Descrição</label>
              <textarea id="det-desc" rows={4} value={descricao} disabled={!p.podeEditar} placeholder="Adicione uma descrição…" onChange={(e) => setDescricao(e.target.value)}
                onBlur={() => descricao !== p.descricao && salvar({ descricao })} className="campo" />
            </div>

            {tiposFilho.length > 0 && (
              <section aria-labelledby="det-filhos">
                <div className="mb-2 flex items-center gap-3">
                  <h3 id="det-filhos" className="font-semibold">Itens filhos</h3>
                  <span className="text-sm text-suave">{p.concluidos} de {p.filhos.length} concluídos</span>
                  {p.podeEditar && <span className="ml-auto flex gap-2">{tiposFilho.map((t) => (
                    <button key={t} type="button" onClick={() => p.onAdicionarFilho([t], p.id)} className="flex items-center gap-1 text-sm font-medium text-marca hover:underline"><Plus size={14} aria-hidden />{t === "USER_STORY" ? "User Story" : t === "FEATURE" ? "Feature" : t === "TASK" ? "Task" : "Bug"}</button>))}</span>}
                </div>
                <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso dos filhos">
                  <div className="h-full bg-marca" style={{ width: `${p.pct}%` }} /></div>
                <ul className="divide-y divide-borda">
                  {p.filhos.map((f) => (
                    <li key={f.id} className="flex items-center gap-3 py-2">
                      <TipoIcon tipo={f.tipo} tamanho={18} />
                      <button type="button" onClick={() => p.onAbrir(f.id)} className={`flex-1 truncate text-left text-sm hover:underline ${f.concluido ? "text-suave line-through" : ""}`}>{f.titulo}</button>
                      <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs">{f.statusNome}</span>
                      {f.resp && <Avatar nome={f.resp.nome} cor={f.resp.cor} tamanho={24} />}
                    </li>
                  ))}
                  {p.filhos.length === 0 && <li className="py-3 text-sm text-suave">Nenhum item filho ainda.</li>}
                </ul>
              </section>
            )}

            <section aria-label="Atividade">
              <div role="tablist" className="mb-3 flex gap-4 border-b border-borda text-sm">
                {([["com", `Comentários (${p.comentarios.length})`], ["hist", "Histórico"], ["anx", `Anexos (${p.anexos.length})`]] as const).map(([k, n]) => (
                  <button key={k} role="tab" aria-selected={aba === k} type="button" onClick={() => setAba(k)} className={`-mb-px border-b-2 pb-2 ${aba === k ? "border-marca font-semibold" : "border-transparent text-suave"}`}>{n}</button>))}
              </div>
              {aba === "com" && (
                <div className="space-y-3">
                  {p.comentarios.map((c) => (<div key={c.id} className="flex gap-3"><Avatar nome={c.autor} cor={c.cor} tamanho={30} />
                    <div><p className="text-sm"><b>{c.autor}</b> <span className="text-suave">· {c.quando}</span></p><p className="whitespace-pre-wrap text-sm">{c.texto}</p></div></div>))}
                  {p.podeEditar && (
                    <form onSubmit={enviarComentario} className="flex gap-2">
                      <label htmlFor="det-com" className="sr-only">Comentário</label>
                      <input id="det-com" className="campo" placeholder="Escreva um comentário..." value={texto} onChange={(e) => setTexto(e.target.value)} />
                      <button className="btn btn-primario" disabled={!texto.trim()}>Comentar</button></form>)}
                </div>
              )}
              {aba === "hist" && (
                <ul className="space-y-2 text-sm">{p.historico.map((h) => (<li key={h.id}><b>{h.autor}</b> {h.acao}{h.detalhe && <span className="text-suave"> ({h.detalhe})</span>} <span className="text-suave">· {h.quando}</span></li>))}</ul>
              )}
              {aba === "anx" && (
                <div className="space-y-2 text-sm">
                  {p.anexos.map((a) => (<p key={a.id} className="flex items-center gap-2"><Paperclip size={14} aria-hidden /><a className="text-marca underline" href={`/api/anexos/${a.id}`}>{a.nome}</a><span className="text-suave">{a.tamanho} · {a.autor} · {a.quando}</span></p>))}
                  {p.podeEditar && <label className="btn inline-flex cursor-pointer"><Paperclip size={14} aria-hidden />Anexar arquivo<input type="file" className="sr-only" onChange={anexar} /></label>}
                </div>
              )}
            </section>
          </div>

          <aside aria-label="Campos" className="flex min-h-0 flex-col border-l border-borda bg-fundo/50">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              <h3 className="font-semibold">Campos <span className="text-xs font-normal text-suave">definidos pelo board</span></h3>
              {campos.filter((c) => c.visivelNoFormulario).map((c) => {
                const id = `det-c-${c.id}`;
                return (
                  <div key={c.id}>
                    <label htmlFor={id} className="block text-sm font-medium">{c.nome}{c.obrigatorio && <span className="text-bug"> *</span>}</label>
                    <p className="mb-1 text-xs text-suave">{TIPOS_DADO[c.tipoDado]}</p>
                    {c.chaveSistema === "status" ? (
                      <select id={id} className="campo" disabled={!p.podeEditar} value={p.columnId}
                        onChange={(e) => start(async () => { const r = await moverCardAction(p.id, e.target.value); if (!r.ok) setErro(r.erro); else router.refresh(); })}>
                        {p.colunas.map((k) => <option key={k.id} value={k.id}>{k.nome}</option>)}</select>
                    ) : c.chaveSistema === "responsavel" ? (
                      <ResponsaveisInput valor={resp} pessoas={p.pessoas} desabilitado={!p.podeEditar} onChange={(v) => { setResp(v); salvar({ responsaveis: v }); }} />
                    ) : (
                      <CampoInput id={id} campo={c} valor={valores[c.id]} pessoas={p.pessoas} itens={p.itensLeves} desabilitado={!p.podeEditar}
                        formulaTexto={c.tipoDado === "FORMULA" ? String(calcularFormula(c, { columnNome: p.columnNome, valores }, campos) === true ? "Sim" : calcularFormula(c, { columnNome: p.columnNome, valores }, campos) === false ? "Não" : calcularFormula(c, { columnNome: p.columnNome, valores }, campos) ?? "—") : undefined}
                        onChange={(v) => { setValores((x) => ({ ...x, [c.id]: v })); if (["LISTA", "CHECKBOX", "USUARIO", "DATA", "VINCULO", "MULTISSELECAO"].includes(c.tipoDado)) salvarCampo(c.id, v); }}
                        onBlur={() => !["LISTA", "CHECKBOX", "USUARIO", "DATA", "VINCULO", "MULTISSELECAO"].includes(c.tipoDado) && valores[c.id] !== p.valores[c.id] && salvarCampo(c.id, valores[c.id])} />
                    )}
                    {void valorLegivel}
                  </div>
                );
              })}
            </div>
            <footer className="space-y-2 border-t border-borda p-4 text-xs text-suave">
              {p.podeEditar && (confirmaExcluir ? (
                <div className="space-y-2 rounded-lg bg-red-50 p-3 text-red-900">
                  <p>{p.filhos.length > 0 ? `Este item tem ${p.filhos.length} filho(s). O que fazer com eles?` : "Excluir este item?"}</p>
                  {p.filhos.length > 0 ? (<><button type="button" className="btn btn-perigo w-full" onClick={() => excluir("filhos")}>Excluir item e filhos</button>
                    <button type="button" className="btn w-full" onClick={() => excluir("desvincular")}>Excluir e desvincular filhos</button></>)
                    : <button type="button" className="btn btn-perigo w-full" onClick={() => excluir("desvincular")}>Excluir</button>}
                  <button type="button" className="btn w-full" onClick={() => setConfirmaExcluir(false)}>Cancelar</button>
                </div>
              ) : <button type="button" className="flex items-center gap-1 text-bug hover:underline" onClick={() => setConfirmaExcluir(true)}><Trash2 size={14} aria-hidden />Excluir card</button>)}
              <p>Criado por {p.criadoPor} em {p.criadoEm} · Atualizado {p.atualizadoHa}</p>
            </footer>
          </aside>
        </div>
      </div>
    </dialog>
  );
}
