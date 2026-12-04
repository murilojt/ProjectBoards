import { z } from "zod";

const cor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida.");

export const boardSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do board.").max(80),
  prefixo: z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/, "Use de 2 a 6 letras (ex.: DAD)."),
  cor,
});
export const boardUpdateSchema = boardSchema.omit({ prefixo: true });

export const colunaSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome da coluna.").max(40),
  cor,
  categoriaStatus: z.enum(["PENDENTE", "EM_PROGRESSO", "CONCLUIDO"]),
  limiteWip: z.number().int().min(1).max(999).nullable(),
});

export const usuarioSchema = z.object({
  nome: z.string().trim().min(2),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  senha: z.string().min(8, "A senha precisa ter ao menos 8 caracteres."),
  papel: z.enum(["ADMIN", "MEMBRO", "LEITOR"]),
});
