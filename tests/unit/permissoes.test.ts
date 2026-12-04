import { describe, expect, it } from "vitest";
import { exigir, pode, papelEfetivo, PermissaoError } from "@/server/domain/permissions";

describe("permissões", () => {
  it("só admin exclui campos", () => {
    expect(pode("ADMIN", "campo:excluir")).toBe(true);
    expect(pode("MEMBRO", "campo:excluir")).toBe(false);
    expect(pode("LEITOR", "campo:excluir")).toBe(false);
    expect(() => exigir("MEMBRO", "campo:excluir")).toThrow(PermissaoError);
  });
  it("leitor só visualiza", () => {
    expect(pode("LEITOR", "card:ver")).toBe(true);
    expect(pode("LEITOR", "card:editar")).toBe(false);
    expect(pode("LEITOR", "coluna:gerenciar")).toBe(false);
  });
  it("papel efetivo usa o mais restritivo", () => {
    expect(papelEfetivo("MEMBRO", "LEITOR")).toBe("LEITOR");
    expect(papelEfetivo("LEITOR", "MEMBRO")).toBe("LEITOR");
    expect(papelEfetivo("ADMIN", "LEITOR")).toBe("ADMIN");
    expect(papelEfetivo("MEMBRO", null)).toBe("MEMBRO");
  });
});
