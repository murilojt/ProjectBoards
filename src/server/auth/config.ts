import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Papel } from "@prisma/client";
import { db } from "@/server/db";

const loginSchema = z.object({ email: z.string().email(), senha: z.string().min(1) });

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/entrar" },
  trustHost: true,
  providers: [
    Credentials({
      credentials: { email: {}, senha: {} },
      async authorize(raw) {
        const p = loginSchema.safeParse(raw);
        if (!p.success) return null;
        const user = await db.user.findUnique({ where: { email: p.data.email.toLowerCase() } });
        if (!user || !user.ativo) return null;
        if (!(await bcrypt.compare(p.data.senha, user.senhaHash))) return null;
        return { id: user.id, name: user.nome, email: user.email };
      },
    }),
    // SSO futuro: adicionar providers (Microsoft Entra ID, Google...) aqui.
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.uid) session.user.id = token.uid as string;
      return session;
    },
  },
});

export type SessaoUsuario = { id: string; nome: string; email: string; papel: Papel; avatarCor: string };
