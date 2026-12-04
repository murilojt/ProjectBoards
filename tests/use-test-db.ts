// Executa em cada worker: aponta o Prisma para o banco de testes.
const base = process.env.DATABASE_URL!;
process.env.DATABASE_URL = base.replace(/\/([^/?]+)(\?|$)/, (_m, db, q) => (db.endsWith("_test") ? `/${db}${q}` : `/${db}_test${q}`));
