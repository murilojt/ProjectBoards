"use server";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireUser } from "@/server/auth/session";
import { PermissaoError } from "@/server/domain/permissions";
import { HierarquiaError } from "@/server/domain/hierarchy";
import { NaoEncontradoError, ValidacaoError } from "@/server/services/errors";
import * as itens from "@/server/services/workItems";
import * as fields from "@/server/services/fields";
import * as prefs from "@/server/services/prefs";
import type { TipoCard } from "@prisma/client";
import type { Resultado } from "./resultado";


async function seguro<T>(fn: (u: Awaited<ReturnType<typeof requireUser>>) => Promise<T>): Promise<Resultado<T>> {
  const user = await requireUser();
  try {
    const dados = await fn(user);
    revalidatePath("/", "layout");
    return { ok: true, dados };
  } catch (e) {
    if (e instanceof ZodError) return { ok: false, erro: e.issues[0]?.message ?? "Dados inválidos." };
    if (e instanceof PermissaoError || e instanceof ValidacaoError || e instanceof NaoEncontradoError || e instanceof HierarquiaError) return { ok: false, erro: e.message };
    throw e;
  }
}

export async function criarCardAction(boardId: string, entrada: unknown) { return seguro(async (u) => (await itens.criarItem(u, boardId, entrada)).id); }
export async function atualizarCardAction(itemId: string, entrada: unknown) { return seguro((u) => itens.atualizarItem(u, itemId, entrada)); }
export async function moverCardAction(itemId: string, columnId: string, posicao?: number) { return seguro((u) => itens.moverItem(u, itemId, columnId, posicao)); }
export async function concluirCardAction(itemId: string, concluido: boolean) { return seguro((u) => itens.definirConclusao(u, itemId, concluido)); }
export async function excluirCardAction(itemId: string, modo: "filhos" | "desvincular") { return seguro((u) => itens.excluirItem(u, itemId, modo)); }
export async function comentarAction(itemId: string, texto: string) { return seguro(async (u) => { await itens.comentar(u, itemId, texto); }); }
export async function anexarAction(itemId: string, f: FormData) {
  return seguro(async (u) => {
    const arq = f.get("arquivo");
    if (!(arq instanceof File) || arq.size === 0) throw new ValidacaoError("Escolha um arquivo.");
    await itens.anexar(u, itemId, { nome: arq.name, mime: arq.type, dados: Buffer.from(await arq.arrayBuffer()) });
  });
}
export async function salvarPreferenciaAction(boardId: string, patch: Parameters<typeof prefs.salvarPreferencia>[2]) { return seguro((u) => prefs.salvarPreferencia(u, boardId, patch)); }
export async function visibilidadeCampoAction(boardId: string, fieldId: string, tipo: TipoCard, patch: { visivelNoFormulario?: boolean; visivelNoCard?: boolean }) {
  return seguro((u) => fields.definirVisibilidadeNoBoard(u, boardId, fieldId, tipo, patch));
}
