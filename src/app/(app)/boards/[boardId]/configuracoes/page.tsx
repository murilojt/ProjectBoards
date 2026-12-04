import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { obterBoard, lerConfig } from "@/server/services/boards";
import { formularioDoTipo } from "@/server/services/fields";
import { NaoEncontradoError } from "@/server/services/errors";
import { pode } from "@/server/domain/permissions";
import { CATEGORIAS, TIPOS, TIPO_INFO } from "@/lib/tipos";
import { Aviso } from "@/components/layout/Aviso";
import { CamposDoBoardEditor } from "@/components/board/CamposDoBoardEditor";
import { TipoIcon } from "@/components/board/TipoIcon";
import {
  criarColunaAction, editarBoardAction, editarColunaAction, excluirBoardAction, excluirColunaAction, moverColunaAction,
} from "@/server/actions";
import type { TipoCard } from "@prisma/client";

function CamposColuna({ c }: { c?: { nome: string; cor: string; categoriaStatus: string; limiteWip: number | null } }) {
  return (
    <>
      <input name="nome" required defaultValue={c?.nome} aria-label="Nome da coluna" className="campo w-44" placeholder="Nome" />
      <input name="cor" type="color" defaultValue={c?.cor ?? "#6B7280"} aria-label="Cor da coluna" className="h-9 w-12 rounded border border-borda" />
      <select name="categoriaStatus" defaultValue={c?.categoriaStatus ?? "PENDENTE"} aria-label="Categoria de status" className="campo w-40">
        {Object.entries(CATEGORIAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <input name="limiteWip" type="number" min={1} defaultValue={c?.limiteWip ?? ""} aria-label="Limite de WIP" placeholder="WIP" className="campo w-20" />
    </>
  );
}

export default async function ConfigBoard({
  params, searchParams,
}: { params: Promise<{ boardId: string }>; searchParams: Promise<{ erro?: string; ok?: string; aba?: string; tipo?: string }> }) {
  const user = await requireUser();
  const { boardId } = await params;
  const { erro, ok, aba: abaQ, tipo: tipoQ } = await searchParams;
  const aba = ["geral", "colunas", "campos", "regras", "permissoes"].includes(abaQ ?? "") ? abaQ! : "geral";
  const tipo = (TIPOS.includes(tipoQ as TipoCard) ? tipoQ : "USER_STORY") as TipoCard;
  const { board, papel } = await obterBoard(user, boardId).catch((e) => {
    if (e instanceof NaoEncontradoError) notFound();
    throw e;
  });
  const edita = pode(papel, "coluna:gerenciar");
  const base = `/boards/${board.id}/configuracoes`;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-1 text-2xl font-semibold">Personalizar board</h1>
      <p className="mb-6 text-suave">{board.nome} · prefixo {board.prefixo} · <Link className="text-marca underline" href={`/boards/${board.id}`}>voltar ao board</Link></p>
      <Aviso erro={erro} ok={ok} />

      <nav aria-label="Seções" className="mb-6 flex gap-5 border-b border-borda text-sm">
        {([["geral", "Geral"], ["colunas", "Colunas e fluxo"], ["campos", "Campos do card"], ["regras", "Regras e automações"], ["permissoes", "Permissões"]] as const).map(([k, n]) => (
          <Link key={k} href={`${base}?aba=${k}`} aria-current={aba === k ? "page" : undefined}
            className={`-mb-px border-b-2 pb-2 ${aba === k ? "border-marca font-semibold" : "border-transparent text-suave hover:text-texto"}`}>
            {n}{(k === "regras" || k === "permissoes") && <em className="ml-1 text-xs">(em breve)</em>}
          </Link>
        ))}
      </nav>

      {aba === "geral" && (
        <>
          <section className="painel mb-8 p-6" aria-labelledby="geral">
            <h2 id="geral" className="mb-4 font-semibold">Geral</h2>
            <form action={editarBoardAction.bind(null, board.id)} className="flex flex-wrap items-end gap-3">
              <div><label htmlFor="nome" className="rotulo">Nome</label><input id="nome" name="nome" required defaultValue={board.nome} className="campo w-72" disabled={!edita} /></div>
              <div><label htmlFor="cor" className="rotulo">Cor</label><input id="cor" name="cor" type="color" defaultValue={board.cor} className="h-9 w-14 rounded border border-borda" disabled={!edita} /></div>
              {edita && <button className="btn btn-primario">Salvar</button>}
            </form>
          </section>
          <section className="painel mb-8 p-6" aria-labelledby="hier">
            <h2 id="hier" className="mb-3 font-semibold">Tipos de card e hierarquia</h2>
            <p className="flex flex-wrap items-center gap-2 text-sm">
              {TIPOS.slice(0, 3).map((t) => (<span key={t} className="flex items-center gap-2"><TipoIcon tipo={t} />{TIPO_INFO[t].nome}<span className="text-suave">›</span></span>))}
              <span className="flex items-center gap-2"><TipoIcon tipo="TASK" />Task<span className="text-suave">/</span><TipoIcon tipo="BUG" />Bug</span>
            </p>
          </section>
          {pode(papel, "board:excluir") && (
            <form action={excluirBoardAction.bind(null, board.id)}><button className="btn btn-perigo">Excluir board</button></form>
          )}
        </>
      )}

      {aba === "colunas" && (
        <section className="painel p-6" aria-labelledby="colunas">
          <h2 id="colunas" className="mb-4 font-semibold">Colunas e fluxo</h2>
          <ul className="space-y-3">
            {board.columns.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2">
                <form action={editarColunaAction.bind(null, board.id, c.id)} className="flex flex-wrap items-center gap-2">
                  <CamposColuna c={c} />
                  {edita && <button className="btn">Salvar</button>}
                </form>
                {edita && (
                  <>
                    <form action={moverColunaAction.bind(null, board.id, c.id, -1)}><button className="btn px-2" aria-label={`Mover ${c.nome} para cima`} disabled={i === 0}><ArrowUp size={16} aria-hidden /></button></form>
                    <form action={moverColunaAction.bind(null, board.id, c.id, 1)}><button className="btn px-2" aria-label={`Mover ${c.nome} para baixo`} disabled={i === board.columns.length - 1}><ArrowDown size={16} aria-hidden /></button></form>
                    <form action={excluirColunaAction.bind(null, board.id, c.id)}><button className="btn px-2 text-bug" aria-label={`Excluir coluna ${c.nome}`}><Trash2 size={16} aria-hidden /></button></form>
                  </>
                )}
              </li>
            ))}
          </ul>
          {edita && (
            <form action={criarColunaAction.bind(null, board.id)} className="mt-6 flex flex-wrap items-center gap-2 border-t border-borda pt-4">
              <CamposColuna />
              <button className="btn btn-primario">+ Adicionar coluna</button>
            </form>
          )}
        </section>
      )}

      {aba === "campos" && (
        <>
          <nav aria-label="Tipos de card" className="mb-4 flex gap-1">
            {TIPOS.map((x) => (
              <Link key={x} href={`${base}?aba=campos&tipo=${x}`} aria-current={x === tipo ? "page" : undefined}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm ${x === tipo ? "bg-white font-semibold shadow-card" : "text-suave"}`}><TipoIcon tipo={x} />{TIPO_INFO[x].nome}</Link>
            ))}
          </nav>
          <CamposDoBoardEditor boardId={board.id} tipo={tipo} secoes={await formularioDoTipo(tipo, board.id)} exibir={lerConfig(board)} podeEditar={edita} />
        </>
      )}
      {(aba === "regras" || aba === "permissoes") && <p className="painel p-8 text-center text-suave">Em breve.</p>}
    </div>
  );
}
