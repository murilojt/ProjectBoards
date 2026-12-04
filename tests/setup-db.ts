import { execSync } from "node:child_process";
import "dotenv/config";

/** Banco exclusivo dos testes unitários: DATABASE_URL com sufixo _test (criado pelo migrate deploy). */
export default function setup() {
  const base = process.env.DATABASE_URL!;
  const url = base.replace(/\/([^/?]+)(\?|$)/, (_m, db, q) => (db.endsWith("_test") ? `/${db}${q}` : `/${db}_test${q}`));
  process.env.DATABASE_URL = url;
  const env = { ...process.env, DATABASE_URL: url };
  execSync("npx prisma migrate deploy", { env, stdio: "ignore" });
  execSync("npx tsx prisma/seed.ts", { env: { ...env, ADMIN_EMAIL: "admin-teste@exemplo.com" }, stdio: "ignore" });
}
