import type { TipoCard, CategoriaStatus, Papel } from "@prisma/client";

export const TIPOS: TipoCard[] = ["EPIC", "FEATURE", "USER_STORY", "TASK", "BUG"];

export const TIPO_INFO: Record<TipoCard, { nome: string; plural: string; letra: string; cor: string }> = {
  EPIC: { nome: "Epic", plural: "Epics", letra: "E", cor: "#C2410C" },
  FEATURE: { nome: "Feature", plural: "Features", letra: "F", cor: "#7C3AED" },
  USER_STORY: { nome: "User Story", plural: "User Stories", letra: "S", cor: "#2563EB" },
  TASK: { nome: "Task", plural: "Tasks", letra: "T", cor: "#B7791F" },
  BUG: { nome: "Bug", plural: "Bugs", letra: "B", cor: "#DC2626" },
};

export const CATEGORIAS: Record<CategoriaStatus, string> = {
  PENDENTE: "Pendente",
  EM_PROGRESSO: "Em progresso",
  CONCLUIDO: "Concluído",
};

export const PAPEIS: Record<Papel, string> = {
  ADMIN: "Administrador",
  MEMBRO: "Membro",
  LEITOR: "Leitor",
};

export const COLUNAS_PADRAO: { nome: string; cor: string; categoriaStatus: CategoriaStatus }[] = [
  { nome: "A fazer", cor: "#6B7280", categoriaStatus: "PENDENTE" },
  { nome: "Em andamento", cor: "#B45309", categoriaStatus: "EM_PROGRESSO" },
  { nome: "Em revisão", cor: "#92400E", categoriaStatus: "EM_PROGRESSO" },
  { nome: "Homologação", cor: "#5B21B6", categoriaStatus: "EM_PROGRESSO" },
  { nome: "Concluído", cor: "#0F766E", categoriaStatus: "CONCLUIDO" },
];
