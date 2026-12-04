import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { criarBoard, obterBoard, excluirBoard } from "@/server/services/boards";
import { criarColuna, excluirColuna, reordenarColunas } from "@/server/services/columns";
import { PermissaoError } from "@/server/domain/permissions";
import { NaoEncontradoError, ValidacaoError } from "@/server/services/errors";
import type { SessaoUsuario } from "@/server/auth/config";

const mk = (id: string, papel: SessaoUsuario["papel"]): SessaoUsuario => ({ id, nome: id, email: `${id}@t.com`, papel, avatarCor: "#000000" });
const admin = mk("zt-admin", "ADMIN"), membro = mk("zt-membro", "MEMBRO"), leitor = mk("zt-leitor", "LEITOR"), outro = mk("zt-outro", "MEMBRO");

async function limpar() {
  await db.board.deleteMany({ where: { prefixo: { startsWith: "TST" } } });
  await db.user.deleteMany({ where: { id: { startsWith: "zt-" } } });
}

beforeAll(async () => {
  await limpar();
  for (const u of [admin, membro, leitor, outro]) {
    await db.user.create({ data: { id: u.id, nome: u.nome, email: u.email, senhaHash: "x", papel: u.papel } });
  }
});
afterAll(async () => { await limpar(); await db.$disconnect(); });

describe("boards e colunas", () => {
  let boardId = "";
  it("membro cria board com as 5 colunas padrão", async () => {
    const b = await criarBoard(membro, { nome: "Teste", prefixo: "tsta", cor: "#0F766E" });
    boardId = b.id;
    expect(b.prefixo).toBe("TSTA");
    const { board } = await obterBoard(membro, boardId);
    expect(board.columns.map((c) => c.nome)).toEqual(["A fazer", "Em andamento", "Em revisão", "Homologação", "Concluído"]);
  });
  it("leitor não cria board", async () => {
    await expect(criarBoard(leitor, { nome: "X", prefixo: "TSTB", cor: "#0F766E" })).rejects.toBeInstanceOf(PermissaoError);
  });
  it("prefixo duplicado é recusado", async () => {
    await expect(criarBoard(membro, { nome: "Outro", prefixo: "TSTA", cor: "#0F766E" })).rejects.toBeInstanceOf(ValidacaoError);
  });
  it("usuário sem acesso não enxerga o board (404)", async () => {
    await expect(obterBoard(outro, boardId)).rejects.toBeInstanceOf(NaoEncontradoError);
    await expect(obterBoard(admin, boardId)).resolves.toBeTruthy();
  });
  it("leitor-membro do board não gerencia colunas (validação no backend)", async () => {
    await db.boardMember.create({ data: { boardId, userId: leitor.id, papel: "LEITOR" } });
    await expect(criarColuna(leitor, boardId, { nome: "Nova", cor: "#123456", categoriaStatus: "PENDENTE", limiteWip: null })).rejects.toBeInstanceOf(PermissaoError);
  });
  it("cria, reordena e exclui coluna; WIP opcional", async () => {
    const c = await criarColuna(membro, boardId, { nome: "Bloqueado", cor: "#123456", categoriaStatus: "EM_PROGRESSO", limiteWip: 3 });
    expect(c.ordem).toBe(5);
    const { board } = await obterBoard(membro, boardId);
    const ids = board.columns.map((x) => x.id).reverse();
    await reordenarColunas(membro, boardId, ids);
    const dep = await obterBoard(membro, boardId);
    expect(dep.board.columns[0]!.id).toBe(c.id);
    await expect(reordenarColunas(membro, boardId, ids.slice(1))).rejects.toBeInstanceOf(ValidacaoError);
    await excluirColuna(membro, boardId, c.id);
  });
  it("só admin exclui board", async () => {
    await expect(excluirBoard(membro, boardId)).rejects.toBeInstanceOf(PermissaoError);
    await excluirBoard(admin, boardId);
    await expect(obterBoard(admin, boardId)).rejects.toBeInstanceOf(NaoEncontradoError);
  });
});
