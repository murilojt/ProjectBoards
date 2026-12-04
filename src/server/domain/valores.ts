import type { TipoDado } from "@prisma/client";

export type ConfigCampo = { opcoes?: string[]; moeda?: string; casas?: number; expressao?: string; visivelNoCardPadrao?: boolean };

/** Valor vazio? (usado na checagem de obrigatoriedade). Checkbox falso conta como preenchido. */
export function vazio(tipo: TipoDado, v: unknown): boolean {
  if (tipo === "CHECKBOX") return v === null || v === undefined;
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

/** Normaliza e valida o valor bruto vindo do cliente para o tipo de dado. Retorna [ok, valor|erro]. */
export function normalizar(tipo: TipoDado, cfg: ConfigCampo, bruto: unknown): { ok: true; valor: unknown } | { ok: false; erro: string } {
  if (bruto === null || bruto === undefined || bruto === "") return { ok: true, valor: null };
  switch (tipo) {
    case "TEXTO_CURTO": case "TEXTO_LONGO": return { ok: true, valor: String(bruto) };
    case "NUMERO": case "MOEDA": {
      const n = typeof bruto === "number" ? bruto : Number(String(bruto).replace(",", "."));
      return Number.isFinite(n) ? { ok: true, valor: n } : { ok: false, erro: "Número inválido." };
    }
    case "DATA": return /^\d{4}-\d{2}-\d{2}$/.test(String(bruto)) ? { ok: true, valor: String(bruto) } : { ok: false, erro: "Data inválida." };
    case "LISTA": return !cfg.opcoes || cfg.opcoes.includes(String(bruto)) ? { ok: true, valor: String(bruto) } : { ok: false, erro: "Opção inválida." };
    case "MULTISSELECAO": {
      const arr = Array.isArray(bruto) ? bruto.map(String) : String(bruto).split(",").map((s) => s.trim()).filter(Boolean);
      return arr.every((x) => !cfg.opcoes || cfg.opcoes.includes(x)) ? { ok: true, valor: arr } : { ok: false, erro: "Opção inválida." };
    }
    case "CHECKBOX": return { ok: true, valor: bruto === true || bruto === "on" || bruto === "true" };
    case "URL": try { new URL(String(bruto)); return { ok: true, valor: String(bruto) }; } catch { return { ok: false, erro: "URL inválida." }; }
    case "USUARIO": case "VINCULO": return { ok: true, valor: String(bruto) };
    case "FORMULA": return { ok: true, valor: null };
  }
}

export function formatarMoeda(v: number, cfg: ConfigCampo) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cfg.moeda ?? "BRL", minimumFractionDigits: cfg.casas ?? 2, maximumFractionDigits: cfg.casas ?? 2 }).format(v);
}
