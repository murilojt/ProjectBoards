"use client";
import { formatarMoeda } from "@/server/domain/valores";
import type { CampoDoForm } from "@/server/services/fields";
import type { Pessoa } from "@/lib/cardData";

export type OpcaoItem = { id: string; codigo: string; titulo: string };

/** Controle de edição adequado ao tipo de dado. Valor sempre "cru" (string/number/boolean/array). */
export function CampoInput({
  campo, valor, onChange, pessoas, itens = [], desabilitado, id, onBlur, formulaTexto,
}: {
  campo: CampoDoForm; valor: unknown; onChange: (v: unknown) => void; pessoas: Pessoa[]; itens?: OpcaoItem[];
  desabilitado?: boolean; id: string; onBlur?: () => void; formulaTexto?: string;
}) {
  const comum = { id, disabled: desabilitado, onBlur, "aria-required": campo.obrigatorio || undefined };
  switch (campo.tipoDado) {
    case "TEXTO_CURTO": return <input {...comum} className="campo" value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "TEXTO_LONGO": return <textarea {...comum} rows={3} className="campo" value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "NUMERO": return <input {...comum} type="number" step="any" className="campo" value={(valor as number | string) ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "MOEDA": return (
      <div>
        <input {...comum} type="number" step={1 / 10 ** (campo.config.casas ?? 2)} className="campo" value={(valor as number | string) ?? ""} onChange={(e) => onChange(e.target.value)} />
        {valor !== null && valor !== undefined && valor !== "" && <p className="mt-1 text-xs text-suave">{formatarMoeda(Number(valor), campo.config)}</p>}
      </div>
    );
    case "DATA": return <input {...comum} type="date" className="campo" value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "URL": return <input {...comum} type="url" placeholder="https://" className="campo" value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "LISTA": return (
      <select {...comum} className="campo" value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>{(campo.config.opcoes ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
    case "MULTISSELECAO": {
      const sel = (valor as string[]) ?? [];
      return (
        <fieldset disabled={desabilitado} className="flex flex-wrap gap-2">
          {(campo.config.opcoes ?? []).map((o) => (
            <label key={o} className="flex items-center gap-1.5 rounded-md bg-gray-100 px-2 py-1 text-xs">
              <input type="checkbox" checked={sel.includes(o)} className="accent-marca"
                onChange={(e) => { onChange(e.target.checked ? [...sel, o] : sel.filter((x) => x !== o)); }} />{o}
            </label>
          ))}
        </fieldset>
      );
    }
    case "USUARIO": return (
      <select {...comum} className="campo" value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>{pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
    );
    case "CHECKBOX": return (
      <label className="flex items-center gap-2 text-sm"><input {...comum} type="checkbox" className="h-4 w-4 accent-marca" checked={Boolean(valor)} onChange={(e) => onChange(e.target.checked)} />{valor ? "Sim" : "Não"}</label>
    );
    case "VINCULO": return (
      <select {...comum} className="campo" value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>{itens.map((i) => <option key={i.id} value={i.id}>{i.codigo} {i.titulo}</option>)}
      </select>
    );
    case "FORMULA": return <p id={id} className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-suave">{formulaTexto || "Calculado automaticamente"}</p>;
  }
}

/** Responsáveis (multi). */
export function ResponsaveisInput({ valor, onChange, pessoas, desabilitado, onBlur }: { valor: string[]; onChange: (v: string[]) => void; pessoas: Pessoa[]; desabilitado?: boolean; onBlur?: () => void }) {
  return (
    <fieldset disabled={desabilitado} className="flex flex-wrap gap-2" onBlur={onBlur}>
      <legend className="sr-only">Responsáveis</legend>
      {pessoas.map((p) => (
        <label key={p.id} className="flex items-center gap-1.5 rounded-md bg-gray-100 px-2 py-1 text-xs">
          <input type="checkbox" className="accent-marca" checked={valor.includes(p.id)}
            onChange={(e) => onChange(e.target.checked ? [...valor, p.id] : valor.filter((x) => x !== p.id))} />{p.nome}
        </label>
      ))}
    </fieldset>
  );
}
