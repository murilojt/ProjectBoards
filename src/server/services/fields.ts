import { z } from "zod";
import { db } from "@/server/db";
import { exigir } from "@/server/domain/permissions";
import { validarFormula } from "@/server/domain/formula";
import { TIPOS } from "@/lib/tipos";
import { obterBoard } from "./boards";
import { NaoEncontradoError, ValidacaoError } from "./errors";
import type { SessaoUsuario } from "@/server/auth/config";
import type { Prisma, TipoCard, TipoDado } from "@prisma/client";
import type { ConfigCampo } from "@/server/domain/valores";

import { TIPOS_DADO } from "./fields-info";
export { TIPOS_DADO };
const tipoCardEnum = z.enum(["EPIC", "FEATURE", "USER_STORY", "TASK", "BUG"]);
const tipoDadoEnum = z.enum(Object.keys(TIPOS_DADO) as [TipoDado, ...TipoDado[]]);

export const campoSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do campo.").max(60),
  tipoDado: tipoDadoEnum,
  config: z.object({
    opcoes: z.array(z.string().trim().min(1)).optional(),
    moeda: z.string().optional(),
    casas: z.number().int().min(0).max(6).optional(),
    expressao: z.string().optional(),
    visivelNoCardPadrao: z.boolean().optional(),
  }).default({}),
  isSystemDefault: z.boolean().default(false),
  secaoPadrao: z.string().trim().min(1).default("Campos adicionais"),
  tipos: z.array(z.object({ tipoCard: tipoCardEnum, obrigatorio: z.boolean().default(false) })).default([]),
});

function checarConfig(d: z.infer<typeof campoSchema>) {
  if ((d.tipoDado === "LISTA" || d.tipoDado === "MULTISSELECAO") && !(d.config.opcoes?.length)) {
    throw new ValidacaoError("Informe ao menos uma opção para o campo de lista.");
  }
  if (d.tipoDado === "FORMULA") {
    if (!d.config.expressao?.trim()) throw new ValidacaoError("Informe a fórmula.");
    const erro = validarFormula(d.config.expressao);
    if (erro) throw new ValidacaoError(`Fórmula inválida: ${erro}`);
  }
}

async function secaoPorNome(tipoCard: TipoCard, nome: string, isSystem = false) {
  const existente = await db.formSection.findFirst({ where: { tipoCard, nome } });
  if (existente) return existente;
  const ult = await db.formSection.aggregate({ where: { tipoCard }, _max: { ordem: true } });
  return db.formSection.create({ data: { tipoCard, nome, isSystem, ordem: (ult._max.ordem ?? -1) + 1 } });
}

async function proximaOrdem(secaoId: string) {
  const r = await db.fieldTypeConfig.aggregate({ where: { secaoId }, _max: { ordem: true } });
  return (r._max.ordem ?? -1) + 1;
}

export async function listarCampos() {
  return db.fieldDefinition.findMany({
    where: { deletedAt: null },
    include: { typeConfigs: true },
    orderBy: [{ isSystemDefault: "desc" }, { secaoPadrao: "asc" }, { createdAt: "asc" }],
  });
}

export async function criarCampo(user: SessaoUsuario, entrada: unknown) {
  exigir(user.papel, "campo:gerenciar");
  const d = campoSchema.parse(entrada);
  checarConfig(d);
  const def = await db.fieldDefinition.create({
    data: { nome: d.nome, tipoDado: d.tipoDado, config: d.config as Prisma.InputJsonValue, isSystemDefault: d.isSystemDefault, secaoPadrao: d.secaoPadrao },
  });
  // Campo padrão do sistema: aparece em todos os tipos de card automaticamente.
  const tipos = d.isSystemDefault ? TIPOS.map((t) => ({ tipoCard: t, obrigatorio: false })) : d.tipos;
  for (const t of tipos) await vincularAoTipo(def.id, t.tipoCard, t.obrigatorio, d.isSystemDefault ? "Campos padrão do sistema" : d.secaoPadrao, d.isSystemDefault);
  return def;
}

async function vincularAoTipo(fieldId: string, tipoCard: TipoCard, obrigatorio: boolean, nomeSecao: string, sistema = false) {
  const secao = await secaoPorNome(tipoCard, nomeSecao, sistema);
  await db.fieldTypeConfig.upsert({
    where: { fieldId_tipoCard: { fieldId, tipoCard } },
    update: { ativo: true, obrigatorio },
    create: { fieldId, tipoCard, ativo: true, obrigatorio, secaoId: secao.id, ordem: await proximaOrdem(secao.id) },
  });
}

export async function editarCampo(user: SessaoUsuario, fieldId: string, entrada: unknown) {
  exigir(user.papel, "campo:gerenciar");
  const atual = await db.fieldDefinition.findFirst({ where: { id: fieldId, deletedAt: null } });
  if (!atual) throw new NaoEncontradoError("Campo não encontrado.");
  const d = campoSchema.omit({ tipos: true, tipoDado: true }).extend({ tipoDado: tipoDadoEnum.optional() }).parse(entrada);
  checarConfig({ ...d, tipoDado: atual.tipoDado, tipos: [] } as z.infer<typeof campoSchema>);
  return db.fieldDefinition.update({ where: { id: fieldId }, data: { nome: d.nome, config: d.config as Prisma.InputJsonValue, secaoPadrao: d.secaoPadrao } });
}

/** Célula da matriz: liga/desliga o campo em um tipo, e/ou marca obrigatório. */
export async function definirCampoNoTipo(user: SessaoUsuario, fieldId: string, tipoCard: TipoCard, patch: { ativo?: boolean; obrigatorio?: boolean }) {
  exigir(user.papel, "campo:gerenciar");
  const def = await db.fieldDefinition.findFirst({ where: { id: fieldId, deletedAt: null } });
  if (!def) throw new NaoEncontradoError("Campo não encontrado.");
  if (def.chaveSistema === "status" && (patch.ativo === false || patch.obrigatorio === false)) throw new ValidacaoError("O campo Status é essencial e não pode ser desativado.");
  const cfg = await db.fieldTypeConfig.findUnique({ where: { fieldId_tipoCard: { fieldId, tipoCard } } });
  if (!cfg) {
    if (patch.ativo === false) return;
    await vincularAoTipo(fieldId, tipoCard, patch.obrigatorio ?? false, def.isSystemDefault ? "Campos padrão do sistema" : def.secaoPadrao, def.isSystemDefault);
    return;
  }
  const ativo = patch.ativo ?? cfg.ativo;
  await db.fieldTypeConfig.update({ where: { id: cfg.id }, data: { ativo, obrigatorio: ativo ? (patch.obrigatorio ?? cfg.obrigatorio) : false } });
}

export async function criarSecao(user: SessaoUsuario, tipoCard: TipoCard, nome: string) {
  exigir(user.papel, "campo:gerenciar");
  if (!nome.trim()) throw new ValidacaoError("Informe o nome da seção.");
  return secaoPorNome(tipoCard, nome.trim());
}

/** Move um campo para uma seção/posição dentro de um tipo. `ordemIds` = ids de campos na nova ordem da seção. */
export async function organizarSecao(user: SessaoUsuario, tipoCard: TipoCard, secaoId: string, fieldIds: string[]) {
  exigir(user.papel, "campo:gerenciar");
  await db.$transaction(fieldIds.map((fieldId, ordem) =>
    db.fieldTypeConfig.update({ where: { fieldId_tipoCard: { fieldId, tipoCard } }, data: { secaoId, ordem } })));
}

export async function excluirCampo(user: SessaoUsuario, fieldId: string) {
  exigir(user.papel, "campo:excluir");
  const def = await db.fieldDefinition.findFirst({ where: { id: fieldId, deletedAt: null } });
  if (!def) throw new NaoEncontradoError("Campo não encontrado.");
  if (def.chaveSistema) throw new ValidacaoError("Campos essenciais do sistema (Status e Responsável) não podem ser excluídos.");
  await db.$transaction([
    db.fieldValue.deleteMany({ where: { fieldId } }),
    db.fieldDefinition.update({ where: { id: fieldId }, data: { deletedAt: new Date() } }),
  ]);
}

import type { CampoDoForm, SecaoDoForm } from "./fields-info";
export type { CampoDoForm, SecaoDoForm };

/**
 * Formulário de um tipo, com a visibilidade resolvida para o board (se informado).
 * `incluirInativos`: usado na tela de administração. Visibilidade padrão = visível no formulário;
 * visível no card = config.visivelNoCardPadrao. Sobrescritas por board vêm de BoardFieldVisibility.
 */
export async function formularioDoTipo(tipoCard: TipoCard, boardId?: string, incluirInativos = false): Promise<SecaoDoForm[]> {
  const secoes = await db.formSection.findMany({
    where: { tipoCard },
    orderBy: { ordem: "asc" },
    include: { fields: { where: { field: { deletedAt: null }, ...(incluirInativos ? {} : { ativo: true }) }, orderBy: { ordem: "asc" }, include: { field: true } } },
  });
  const over = boardId ? await db.boardFieldVisibility.findMany({ where: { boardId, tipoCard } }) : [];
  return secoes
    .map((s) => ({
      id: s.id, nome: s.nome, isSystem: s.isSystem,
      campos: s.fields.map((c): CampoDoForm => {
        const o = over.find((x) => x.fieldId === c.fieldId);
        const cfg = c.field.config as ConfigCampo;
        return {
          id: c.fieldId, nome: c.field.nome, tipoDado: c.field.tipoDado, config: cfg, chaveSistema: c.field.chaveSistema,
          isSystemDefault: c.field.isSystemDefault, obrigatorio: c.obrigatorio, ativo: c.ativo, ordem: c.ordem,
          visivelNoFormulario: o?.visivelNoFormulario ?? true,
          visivelNoCard: o?.visivelNoCard ?? Boolean(cfg.visivelNoCardPadrao),
        };
      }),
    }))
    .filter((s) => incluirInativos || s.campos.length > 0);
}

/** Mostrar/ocultar um campo no board (formulário e/ou card). Membro do board pode. */
export async function definirVisibilidadeNoBoard(
  user: SessaoUsuario, boardId: string, fieldId: string, tipoCard: TipoCard,
  patch: { visivelNoFormulario?: boolean; visivelNoCard?: boolean },
) {
  const { papel } = await obterBoard(user, boardId);
  exigir(papel, "coluna:gerenciar");
  const def = await db.fieldDefinition.findFirst({ where: { id: fieldId, deletedAt: null } });
  if (!def) throw new NaoEncontradoError("Campo não encontrado.");
  if (def.chaveSistema === "status" && patch.visivelNoFormulario === false) throw new ValidacaoError("O campo Status não pode ser ocultado.");
  const cfg = def.config as ConfigCampo;
  await db.boardFieldVisibility.upsert({
    where: { boardId_fieldId_tipoCard: { boardId, fieldId, tipoCard } },
    update: patch,
    create: { boardId, fieldId, tipoCard, visivelNoFormulario: patch.visivelNoFormulario ?? true, visivelNoCard: patch.visivelNoCard ?? Boolean(cfg.visivelNoCardPadrao) },
  });
}
