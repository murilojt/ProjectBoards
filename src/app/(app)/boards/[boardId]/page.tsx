import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { obterBoard, lerConfig } from "@/server/services/boards";
import { NaoEncontradoError } from "@/server/services/errors";
import { todosItensDoBoard, obterItem } from "@/server/services/workItems";
import { formularioDoTipo } from "@/server/services/fields";
import { obterPreferencia } from "@/server/services/prefs";
import { listarPessoas } from "@/server/services/users";
import { pode } from "@/server/domain/permissions";
import { montarCard, calcularFormula, type CardData } from "@/lib/cardData";
import { haTempo, dataCurta, tamanhoLegivel } from "@/lib/dataFmt";
import { contarFilhos } from "@/server/domain/progress";
import { TIPOS } from "@/lib/tipos";
import { db } from "@/server/db";
import type { NoGantt } from "@/lib/gantt";
import { KanbanBoard } from "@/components/board/KanbanBoard";
import type { DetalheProps } from "@/components/card-detail/CardDetail";
import type { SecaoDoForm } from "@/server/services/fields";
import type { TipoCard } from "@prisma/client";

export default async function BoardPage({ params, searchParams }: { params: Promise<{ boardId: string }>; searchParams: Promise<{ card?: string }> }) {
  const user = await requireUser();
  const { boardId } = await params;
  const { card } = await searchParams;
  const { board, papel } = await obterBoard(user, boardId).catch((e) => { if (e instanceof NaoEncontradoError) notFound(); throw e; });

  const [itens, pessoasDb, pref] = await Promise.all([todosItensDoBoard(user, boardId), listarPessoas(), obterPreferencia(user, boardId)]);
  const pessoas = pessoasDb.map((p) => ({ id: p.id, nome: p.nome, cor: p.avatarCor }));
  const formularios = Object.fromEntries(await Promise.all(TIPOS.map(async (t) => [t, await formularioDoTipo(t, boardId)]))) as Record<TipoCard, SecaoDoForm[]>;

  const porPai = new Map<string, typeof itens>();
  for (const i of itens) if (i.parentId) porPai.set(i.parentId, [...(porPai.get(i.parentId) ?? []), i]);
  const cards: CardData[] = itens.map((i) => montarCard(board.prefixo, { ...i, filhos: [] }, porPai.get(i.id) ?? [], formularios[i.tipo], pessoas));

  const camposLista = Object.values(formularios).flat().flatMap((s) => s.campos)
    .filter((c) => c.tipoDado === "LISTA" && c.chaveSistema !== "status" && c.visivelNoFormulario)
    .filter((c, i, a) => a.findIndex((x) => x.id === c.id) === i)
    .map((c) => ({ id: c.id, nome: c.nome, opcoes: c.config.opcoes ?? [] }));

  // Gantt: datas vêm dos campos padrão "Data de início" e "Data de entrega"
  const camposData = await db.fieldDefinition.findMany({ where: { chaveSistema: { in: ["data_inicio", "data_entrega"] }, deletedAt: null }, select: { id: true, chaveSistema: true } });
  const campoIniId = camposData.find((c) => c.chaveSistema === "data_inicio")?.id ?? "";
  const campoFimId = camposData.find((c) => c.chaveSistema === "data_entrega")?.id ?? "";
  const dataDe = (i: (typeof itens)[number], fid: string) => { const v = i.values.find((x) => x.fieldId === fid)?.valor; return typeof v === "string" ? v : null; };
  const nosGantt: NoGantt[] = itens.map((i) => ({
    id: i.id, codigo: `${board.prefixo}-${i.numero}`, tipo: i.tipo, titulo: i.titulo, parentId: i.parentId,
    resp: i.assignees[0] ? { nome: i.assignees[0].user.nome, cor: i.assignees[0].user.avatarCor } : null,
    categoria: i.column.categoriaStatus, inicio: dataDe(i, campoIniId), entrega: dataDe(i, campoFimId),
  }));

  let detalhe: DetalheProps | null = null;
  if (card) {
    const d = await obterItem(user, card).catch(() => null);
    if (d && d.item.boardId === boardId) {
      const form = formularios[d.item.tipo];
      const valores = Object.fromEntries(d.item.values.map((v) => [v.fieldId, v.valor]));
      const cont = contarFilhos(d.filhos.map((f) => ({ tipo: f.tipo, categoria: f.column.categoriaStatus })));
      const cd = montarCard(board.prefixo, { ...d.item, filhos: [] }, d.filhos, form, pessoas);
      detalhe = {
        id: d.item.id, codigo: cd.codigo, tipo: d.item.tipo, titulo: d.item.titulo, descricao: d.item.descricao,
        columnId: d.item.columnId, columnNome: d.item.column.nome, boardNome: board.nome,
        podeEditar: pode(papel, "card:editar"), ehAdmin: user.papel === "ADMIN",
        trilha: d.trilha.map((t) => ({ id: t.id, codigo: `${board.prefixo}-${t.numero}`, tipo: t.tipo, titulo: t.titulo })),
        filhos: cd.filhos, pct: cd.pct, concluidos: cont.concluidos,
        responsaveis: d.item.assignees.map((a) => a.userId), valores, form, pessoas,
        colunas: board.columns.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor })),
        itensLeves: itens.filter((i) => i.id !== d.item.id).map((i) => ({ id: i.id, codigo: `${board.prefixo}-${i.numero}`, titulo: i.titulo })),
        criadoPor: d.criador?.nome ?? "—", criadoEm: dataCurta(d.item.createdAt), atualizadoHa: haTempo(d.item.updatedAt),
        comentarios: d.comentarios.map((c) => ({ id: c.id, autor: c.user.nome, cor: c.user.avatarCor, texto: c.texto, quando: haTempo(c.createdAt) })),
        historico: d.historico.map((h) => ({
          id: h.id, autor: h.user.nome, acao: h.acao, quando: haTempo(h.createdAt),
          detalhe: h.antes !== null && h.depois !== null && typeof h.antes !== "object" && typeof h.depois !== "object" ? `${h.antes} → ${h.depois}` : "",
        })),
        anexos: d.anexos.map((a) => ({ id: a.id, nome: a.nome, tamanho: tamanhoLegivel(a.tamanho), autor: a.user.nome, quando: haTempo(a.createdAt) })),
      };
      void calcularFormula;
    }
  }

  return (
    <KanbanBoard
      key={boardId}
      boardId={board.id} boardNome={board.nome} cards={cards} pessoas={pessoas} formularios={formularios}
      colunas={board.columns.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, limiteWip: c.limiteWip, categoria: c.categoriaStatus }))}
      itensLeves={itens.map((i) => ({ id: i.id, codigo: `${board.prefixo}-${i.numero}`, tipo: i.tipo, titulo: i.titulo }))}
      podeEditar={pode(papel, "card:editar")}
      prefs={{ nivel: (["EPIC", "FEATURE", "USER_STORY"].includes(pref.nivelSelecionado) ? pref.nivelSelecionado : "USER_STORY") as "EPIC" | "FEATURE" | "USER_STORY",
        visao: (pref.visao === "linha" ? "gantt" : pref.visao) as "board" | "lista" | "gantt", filhosExpandidos: pref.filhosExpandidos }}
      gantt={{ nos: nosGantt, campoIniId, campoFimId }} exibir={lerConfig(board)} camposLista={camposLista} detalhe={detalhe}
    />
  );
}
