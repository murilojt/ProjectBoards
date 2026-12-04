import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import "dotenv/config";

const db = new PrismaClient();

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "admin@exemplo.com").toLowerCase();
  const senha = process.env.ADMIN_SENHA ?? "troque-esta-senha";
  const nome = process.env.ADMIN_NOME ?? "Administrador";
  const existente = await db.user.findUnique({ where: { email } });
  if (!existente) {
    await db.user.create({ data: { nome, email, papel: "ADMIN", senhaHash: await bcrypt.hash(senha, 10) } });
    console.log(`Administrador criado: ${email}`);
  } else {
    console.log(`Administrador já existe: ${email}`);
  }
  // Os campos padrão do sistema (Status, Responsável, Prioridade, Story points) entram na Fase 5.
}

main().finally(() => db.$disconnect());
