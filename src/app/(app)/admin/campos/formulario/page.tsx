import Link from "next/link";
import { requireUser } from "@/server/auth/session";
import { redirect } from "next/navigation";
import { formularioDoTipo, listarCampos } from "@/server/services/fields";
import { TIPOS, TIPO_INFO } from "@/lib/tipos";
import { TipoIcon } from "@/components/board/TipoIcon";
import { FormularioEditor } from "@/components/fields/FormularioEditor";
import type { TipoCard } from "@prisma/client";

export default async function Formulario({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const user = await requireUser();
  if (user.papel !== "ADMIN") redirect("/");
  const { tipo: t } = await searchParams;
  const tipo = (TIPOS.includes(t as TipoCard) ? t : "USER_STORY") as TipoCard;
  const [secoes, todos] = await Promise.all([formularioDoTipo(tipo, undefined, true), listarCampos()]);
  const usados = new Set(secoes.flatMap((s) => s.campos).filter((c) => c.ativo).map((c) => c.id));
  const existentes = todos.filter((c) => !usados.has(c.id) && !secoes.flatMap((s) => s.campos).some((x) => x.id === c.id)).map((c) => ({ id: c.id, nome: c.nome }));
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-1 flex items-center gap-3"><h1 className="text-2xl font-semibold">Formulário por tipo de card</h1>
        <Link href="/admin/campos" className="btn ml-auto">Ver matriz</Link></div>
      <nav aria-label="Tipos de card" className="mb-6 mt-4 flex gap-1 border-b border-borda">
        {TIPOS.map((x) => (
          <Link key={x} href={`/admin/campos/formulario?tipo=${x}`} aria-current={x === tipo ? "page" : undefined}
            className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2 text-sm ${x === tipo ? "border-marca font-semibold" : "border-transparent text-suave hover:text-texto"}`}>
            <TipoIcon tipo={x} />{TIPO_INFO[x].nome}</Link>))}
      </nav>
      <FormularioEditor key={tipo} tipo={tipo} secoes={secoes} existentes={existentes} ehAdmin={user.papel === "ADMIN"} />
    </div>
  );
}
