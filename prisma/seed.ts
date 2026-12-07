import { PrismaClient, type TipoCard } from "@prisma/client";
import bcrypt from "bcryptjs";
import "dotenv/config";

const db = new PrismaClient();
const TIPOS: TipoCard[] = ["EPIC", "FEATURE", "USER_STORY", "TASK", "BUG"];

const CAMPOS_PADRAO = [
  { chave: "status", nome: "Status", tipoDado: "LISTA" as const, config: {}, tipos: TIPOS },
  { chave: "responsavel", nome: "Responsável", tipoDado: "USUARIO" as const, config: {}, tipos: TIPOS },
  { chave: "prioridade", nome: "Prioridade", tipoDado: "LISTA" as const, config: { opcoes: ["Alta", "Média", "Baixa"], visivelNoCardPadrao: true }, tipos: TIPOS },
  { chave: "data_inicio", nome: "Data de início", tipoDado: "DATA" as const, config: {}, tipos: ["EPIC", "FEATURE", "USER_STORY", "TASK"] as TipoCard[] },
  { chave: "data_entrega", nome: "Data de entrega", tipoDado: "DATA" as const, config: {}, tipos: ["EPIC", "FEATURE", "USER_STORY", "TASK"] as TipoCard[] },
  { chave: "story_points", nome: "Story points", tipoDado: "NUMERO" as const, config: { visivelNoCardPadrao: true }, tipos: ["USER_STORY", "TASK", "BUG"] as TipoCard[] },
];

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "admin@exemplo.com").toLowerCase();
  const senha = process.env.ADMIN_SENHA ?? "troque-esta-senha";
  const nome = process.env.ADMIN_NOME ?? "Administrador";
  if (!(await db.user.findUnique({ where: { email } }))) {
    await db.user.create({ data: { nome, email, papel: "ADMIN", senhaHash: await bcrypt.hash(senha, 10) } });
    console.log(`Administrador criado: ${email}`);
  } else console.log(`Administrador já existe: ${email}`);

  // Campos padrão do sistema (idempotente): aparecem em todos os boards, atuais e futuros.
  for (const c of CAMPOS_PADRAO) {
    let def = await db.fieldDefinition.findUnique({ where: { chaveSistema: c.chave } });
    if (!def) {
      def = await db.fieldDefinition.create({
        data: { nome: c.nome, tipoDado: c.tipoDado, config: c.config, isSystemDefault: true, chaveSistema: c.chave, secaoPadrao: "Campos padrão do sistema" },
      });
    }
    for (const tipo of c.tipos) {
      let secao = await db.formSection.findFirst({ where: { tipoCard: tipo, isSystem: true } });
      if (!secao) secao = await db.formSection.create({ data: { tipoCard: tipo, nome: "Campos padrão do sistema", isSystem: true, ordem: 0 } });
      const existe = await db.fieldTypeConfig.findUnique({ where: { fieldId_tipoCard: { fieldId: def.id, tipoCard: tipo } } });
      if (!existe) {
        const ordem = await db.fieldTypeConfig.count({ where: { secaoId: secao.id } });
        await db.fieldTypeConfig.create({ data: { fieldId: def.id, tipoCard: tipo, secaoId: secao.id, ordem, obrigatorio: c.chave === "status" } });
      }
    }
  }
  console.log("Campos padrão do sistema garantidos.");
}

main().finally(() => db.$disconnect());
