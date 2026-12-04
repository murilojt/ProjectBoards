"use server";
import { seguro } from "@/server/seguro";
import * as fields from "@/server/services/fields";
import type { TipoCard } from "@prisma/client";

export async function criarCampoAction(entrada: unknown) { return seguro(async (u) => (await fields.criarCampo(u, entrada)).id); }
export async function editarCampoAction(id: string, entrada: unknown) { return seguro(async (u) => { await fields.editarCampo(u, id, entrada); }); }
export async function definirCampoNoTipoAction(id: string, tipo: TipoCard, patch: { ativo?: boolean; obrigatorio?: boolean }) {
  return seguro((u) => fields.definirCampoNoTipo(u, id, tipo, patch));
}
export async function criarSecaoAction(tipo: TipoCard, nome: string) { return seguro(async (u) => { await fields.criarSecao(u, tipo, nome); }); }
export async function organizarSecaoAction(tipo: TipoCard, secaoId: string, ids: string[]) { return seguro((u) => fields.organizarSecao(u, tipo, secaoId, ids)); }
export async function excluirCampoAction(id: string) { return seguro((u) => fields.excluirCampo(u, id)); }

/** Versões para <form action>: retornam void. Erros (ex.: não-admin) viram exceção do servidor → 403 lógico. */
export async function alternarCelulaForm(id: string, tipo: TipoCard, ativo: boolean) { const r = await definirCampoNoTipoAction(id, tipo, { ativo }); if (!r.ok) throw new Error(r.erro); }
export async function alternarObrigatorioForm(id: string, tipo: TipoCard, obrigatorio: boolean) { const r = await definirCampoNoTipoAction(id, tipo, { obrigatorio }); if (!r.ok) throw new Error(r.erro); }
export async function excluirCampoForm(id: string) { const r = await excluirCampoAction(id); if (!r.ok) throw new Error(r.erro); }
