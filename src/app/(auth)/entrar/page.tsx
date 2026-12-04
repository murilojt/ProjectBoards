import { signIn } from "@/server/auth/config";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { t } from "@/i18n/pt-BR";

async function entrar(formData: FormData) {
  "use server";
  try {
    await signIn("credentials", {
      email: String(formData.get("email") ?? "").toLowerCase(),
      senha: String(formData.get("senha") ?? ""),
      redirectTo: "/",
    });
  } catch (e) {
    if (e instanceof AuthError) redirect("/entrar?erro=1");
    throw e;
  }
}

export default async function Entrar({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form action={entrar} className="painel w-full max-w-sm space-y-4 p-8">
        <h1 className="text-2xl font-semibold">{t.app}</h1>
        <p className="text-sm text-suave">Entre para acessar seus boards.</p>
        {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{t.credenciaisInvalidas}</p>}
        <div>
          <label htmlFor="email" className="rotulo">{t.email}</label>
          <input id="email" name="email" type="email" required autoComplete="username" className="campo" />
        </div>
        <div>
          <label htmlFor="senha" className="rotulo">{t.senha}</label>
          <input id="senha" name="senha" type="password" required autoComplete="current-password" className="campo" />
        </div>
        <button type="submit" className="btn btn-primario w-full">{t.entrar}</button>
      </form>
    </main>
  );
}
