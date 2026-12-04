import Link from "next/link";
import { Fragment } from "react";
import { Check, Trash2 } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { redirect } from "next/navigation";
import { listarCampos } from "@/server/services/fields";
import { TIPOS_DADO } from "@/lib/camposInfo";
import { TIPOS, TIPO_INFO } from "@/lib/tipos";
import { TipoIcon } from "@/components/board/TipoIcon";
import { BotaoNovoCampo } from "@/components/fields/CampoPanel";
import { alternarCelulaForm, alternarObrigatorioForm, excluirCampoForm } from "@/server/actions-campos";

export default async function Matriz() {
  const user = await requireUser();
  if (user.papel !== "ADMIN") redirect("/");
  const campos = await listarCampos();
  const grupos = new Map<string, typeof campos>();
  for (const c of campos) { const k = c.isSystemDefault ? "Campos padrão do sistema" : c.secaoPadrao; grupos.set(k, [...(grupos.get(k) ?? []), c]); }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-2 flex items-center gap-3">
        <h1 className="text-2xl font-semibold">Campos personalizados por tipo</h1>
        <Link href="/admin/campos/formulario" className="btn ml-auto">Editar formulário por tipo</Link>
        <BotaoNovoCampo />
      </div>
      <p className="mb-4 flex flex-wrap items-center gap-4 text-sm text-suave">
        <span className="flex items-center gap-1.5"><span className="inline-flex h-5 w-5 items-center justify-center rounded bg-story text-white"><Check size={12} aria-hidden /></span>Aparece no tipo</span>
        <span className="flex items-center gap-1.5"><span className="h-5 w-5 rounded border border-dashed border-gray-400" />Não usado</span>
        <span className="flex items-center gap-1.5"><span className="font-bold text-bug">*</span>Obrigatório</span>
        <span>Clique na célula para alternar; clique no asterisco para marcar como obrigatório.</span>
      </p>
      <div className="painel overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-borda text-left"><tr>
            <th scope="col" className="px-4 py-3 font-medium">Campo</th><th scope="col" className="px-4 py-3 font-medium">Tipo de dado</th>
            {TIPOS.map((t) => <th key={t} scope="col" className="px-3 py-3 text-center font-medium"><span className="flex flex-col items-center gap-1"><TipoIcon tipo={t} tamanho={20} /><span className="text-xs">{TIPO_INFO[t].nome}</span></span></th>)}
            <th scope="col" className="px-3 py-3 text-center font-medium">Excluir</th></tr></thead>
          <tbody>
            {[...grupos].map(([secao, lista]) => (
              <Fragment key={secao}>
                <tr className="bg-fundo"><th colSpan={8} scope="colgroup" className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wider text-suave">{secao}</th></tr>
                {lista.map((c) => (
                  <tr key={c.id} className="border-b border-borda last:border-0">
                    <th scope="row" className="px-4 py-2 text-left font-medium">{c.nome}</th>
                    <td className="px-4 py-2"><span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs">{TIPOS_DADO[c.tipoDado]}</span></td>
                    {TIPOS.map((t) => {
                      const cfg = c.typeConfigs.find((x) => x.tipoCard === t);
                      const ativo = Boolean(cfg?.ativo);
                      return (
                        <td key={t} className="px-3 py-2"><div className="flex items-center justify-center gap-1">
                          <form action={alternarCelulaForm.bind(null, c.id, t, !ativo)}>
                            <button aria-label={`${c.nome} em ${TIPO_INFO[t].nome}: ${ativo ? "usado" : "não usado"}`} aria-pressed={ativo}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded ${ativo ? "text-white" : "border border-dashed border-gray-400"}`} style={ativo ? { background: TIPO_INFO[t].cor } : undefined}>
                              {ativo && <Check size={14} aria-hidden />}</button></form>
                          {ativo && (<form action={alternarObrigatorioForm.bind(null, c.id, t, !cfg!.obrigatorio)}>
                            <button aria-label={`${c.nome} obrigatório em ${TIPO_INFO[t].nome}: ${cfg!.obrigatorio ? "sim" : "não"}`} aria-pressed={cfg!.obrigatorio}
                              className={`w-4 text-center font-bold ${cfg!.obrigatorio ? "text-bug" : "text-gray-300 hover:text-gray-500"}`}>*</button></form>)}
                        </div></td>);
                    })}
                    <td className="px-3 py-2 text-center">
                      {c.chaveSistema ? <span className="text-xs text-suave">—</span> : (
                        <details className="relative inline-block text-left">
                          <summary aria-label={`Excluir campo ${c.nome}`} className="btn cursor-pointer list-none px-2 text-bug"><Trash2 size={14} aria-hidden /></summary>
                          <div role="alertdialog" aria-label="Confirmar exclusão" className="painel absolute right-0 z-20 mt-2 w-72 space-y-3 p-4 text-sm">
                            <p>Excluir o campo &lsquo;{c.nome}&rsquo;? Ele será removido de todos os boards e os valores já preenchidos nos cards serão apagados.</p>
                            <div className="flex justify-end gap-2"><Link href="/admin/campos" className="btn">Cancelar</Link>
                              <form action={excluirCampoForm.bind(null, c.id)}><button className="btn btn-perigo">Excluir campo</button></form></div>
                          </div></details>)}
                    </td>
                  </tr>))}
              </Fragment>))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
