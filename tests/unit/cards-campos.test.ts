import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { criarBoard } from "@/server/services/boards";
import { criarItem, moverItem, excluirItem, atualizarItem, definirConclusao, obterItem, itensDoBoard } from "@/server/services/workItems";
import { criarCampo, excluirCampo, formularioDoTipo, definirVisibilidadeNoBoard } from "@/server/services/fields";
import { HierarquiaError } from "@/server/domain/hierarchy";
import { PermissaoError } from "@/server/domain/permissions";
import { ValidacaoError } from "@/server/services/errors";
import type { SessaoUsuario } from "@/server/auth/config";

const mk = (id: string, papel: SessaoUsuario["papel"]): SessaoUsuario => ({ id, nome: id, email: `${id}@t.com`, papel, avatarCor: "#000000" });
const admin = mk("zc-admin", "ADMIN"), membro = mk("zc-membro", "MEMBRO"), leitor = mk("zc-leitor", "LEITOR");

async function limpar() {
  await db.board.deleteMany({ where: { prefixo: { startsWith: "CTT" } } });
  await db.fieldDefinition.deleteMany({ where: { nome: { startsWith: "ZT-" } } });
  await db.user.deleteMany({ where: { id: { startsWith: "zc-" } } });
}
let boardId = "", cols: { id: string; categoriaStatus: string }[] = [];

beforeAll(async () => {
  await limpar();
  for (const u of [admin, membro, leitor]) await db.user.create({ data: { id: u.id, nome: u.nome, email: u.email, senhaHash: "x", papel: u.papel } });
  const b = await criarBoard(membro, { nome: "Cards", prefixo: "CTTA", cor: "#0F766E" });
  boardId = b.id;
  cols = await db.column.findMany({ where: { boardId }, orderBy: { ordem: "asc" } });
});
afterAll(async () => { await limpar(); await db.$disconnect(); });

describe("hierarquia e numeração", () => {
  let epic = "", feat = "", story = "";
  it("cria cadeia Epic → Feature → Story → Task/Bug com IDs sequenciais", async () => {
    const e = await criarItem(membro, boardId, { tipo: "EPIC", titulo: "E" });
    const f = await criarItem(membro, boardId, { tipo: "FEATURE", titulo: "F", parentId: e.id });
    const s = await criarItem(membro, boardId, { tipo: "USER_STORY", titulo: "S", parentId: f.id });
    const t = await criarItem(membro, boardId, { tipo: "TASK", titulo: "T", parentId: s.id });
    const bug = await criarItem(membro, boardId, { tipo: "BUG", titulo: "B", parentId: s.id });
    expect([e, f, s, t, bug].map((i) => i.numero)).toEqual([1, 2, 3, 4, 5]);
    [epic, feat, story] = [e.id, f.id, s.id];
  });
  it("recusa pai inválido (no backend)", async () => {
    await expect(criarItem(membro, boardId, { tipo: "USER_STORY", titulo: "x", parentId: epic })).rejects.toBeInstanceOf(HierarquiaError);
    await expect(atualizarItem(membro, story, { parentId: epic })).rejects.toBeInstanceOf(HierarquiaError);
  });
  it("bug solto é permitido", async () => {
    await expect(criarItem(membro, boardId, { tipo: "BUG", titulo: "solto" })).resolves.toBeTruthy();
  });
  it("leitor não cria", async () => {
    await db.boardMember.create({ data: { boardId, userId: leitor.id, papel: "LEITOR" } });
    await expect(criarItem(leitor, boardId, { tipo: "EPIC", titulo: "x" })).rejects.toBeInstanceOf(PermissaoError);
  });
  it("mover registra no histórico; checkbox conclui e reabre", async () => {
    await moverItem(membro, story, cols[1]!.id);
    let d = await obterItem(membro, story);
    expect(d.item.column.id).toBe(cols[1]!.id);
    expect(d.historico.some((h) => h.acao === "alterou o status")).toBe(true);
    await definirConclusao(membro, story, true);
    d = await obterItem(membro, story);
    expect(d.item.column.categoriaStatus).toBe("CONCLUIDO");
    await definirConclusao(membro, story, false);
    d = await obterItem(membro, story);
    expect(d.item.column.categoriaStatus).toBe("PENDENTE");
  });
  it("filhos do nível aparecem no item", async () => {
    const feats = await itensDoBoard(membro, boardId, ["FEATURE"]);
    expect(feats[0]!.filhos).toHaveLength(1);
    const stories = await itensDoBoard(membro, boardId, ["USER_STORY"]);
    expect(stories[0]!.filhos.map((f) => f.tipo).sort()).toEqual(["BUG", "TASK"]);
  });
  it("excluir com filhos: desvincular ou excluir junto", async () => {
    expect(await excluirItem(membro, feat, "desvincular")).toBe(1);
    const s = await db.workItem.findUnique({ where: { id: story } });
    expect(s?.parentId).toBeNull();
    expect(await excluirItem(membro, story, "filhos")).toBe(3);
  });
});

describe("campos personalizados", () => {
  let campoBug = "";
  it("campo obrigatório só em Bug bloqueia a criação de Bug, não de Task", async () => {
    const c = await criarCampo(admin, { nome: "ZT-Ambiente", tipoDado: "LISTA", config: { opcoes: ["Dev", "Prod"] }, tipos: [{ tipoCard: "BUG", obrigatorio: true }] });
    campoBug = c.id;
    await expect(criarItem(membro, boardId, { tipo: "BUG", titulo: "sem campo" })).rejects.toThrow(/obrigatório: ZT-Ambiente/);
    await expect(criarItem(membro, boardId, { tipo: "BUG", titulo: "ok", campos: { [campoBug]: "Prod" } })).resolves.toBeTruthy();
    await expect(criarItem(membro, boardId, { tipo: "TASK", titulo: "task" })).resolves.toBeTruthy();
    await expect(criarItem(membro, boardId, { tipo: "BUG", titulo: "inválido", campos: { [campoBug]: "Xyz" } })).rejects.toBeInstanceOf(ValidacaoError);
  });
  it("membro não cria nem exclui campos", async () => {
    await expect(criarCampo(membro, { nome: "ZT-X", tipoDado: "TEXTO_CURTO" })).rejects.toBeInstanceOf(PermissaoError);
    await expect(excluirCampo(membro, campoBug)).rejects.toBeInstanceOf(PermissaoError);
    await expect(excluirCampo(leitor, campoBug)).rejects.toBeInstanceOf(PermissaoError);
  });
  it("campo padrão do sistema aparece em board novo e pode ser ocultado nele", async () => {
    const c = await criarCampo(admin, { nome: "ZT-Padrao", tipoDado: "TEXTO_CURTO", isSystemDefault: true });
    const b2 = await criarBoard(membro, { nome: "Novo", prefixo: "CTTB", cor: "#0F766E" });
    let form = await formularioDoTipo("USER_STORY", b2.id);
    expect(form[0]!.nome).toBe("Campos padrão do sistema");
    expect(form.flatMap((s) => s.campos).find((x) => x.id === c.id)?.visivelNoFormulario).toBe(true);
    await definirVisibilidadeNoBoard(membro, b2.id, c.id, "USER_STORY", { visivelNoFormulario: false });
    form = await formularioDoTipo("USER_STORY", b2.id);
    expect(form.flatMap((s) => s.campos).find((x) => x.id === c.id)?.visivelNoFormulario).toBe(false);
    // no outro board continua visível
    form = await formularioDoTipo("USER_STORY", boardId);
    expect(form.flatMap((s) => s.campos).find((x) => x.id === c.id)?.visivelNoFormulario).toBe(true);
  });
  it("admin exclui (soft delete) e apaga os valores já preenchidos", async () => {
    await excluirCampo(admin, campoBug);
    expect(await db.fieldValue.count({ where: { fieldId: campoBug } })).toBe(0);
    const def = await db.fieldDefinition.findUnique({ where: { id: campoBug } });
    expect(def?.deletedAt).not.toBeNull();
    // sem o campo, Bug volta a ser criável
    await expect(criarItem(membro, boardId, { tipo: "BUG", titulo: "livre" })).resolves.toBeTruthy();
  });
  it("não exclui campos essenciais do sistema", async () => {
    const st = await db.fieldDefinition.findUniqueOrThrow({ where: { chaveSistema: "status" } });
    await expect(excluirCampo(admin, st.id)).rejects.toBeInstanceOf(ValidacaoError);
  });
});
