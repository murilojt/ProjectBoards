import type { TipoDado } from "@prisma/client";
import type { ConfigCampo } from "@/server/domain/valores";

export const TIPOS_DADO: Record<TipoDado, string> = {
  TEXTO_CURTO: "Texto curto", TEXTO_LONGO: "Texto longo", NUMERO: "Número", DATA: "Data", LISTA: "Lista",
  MULTISSELECAO: "Multisseleção", USUARIO: "Usuário", CHECKBOX: "Checkbox", MOEDA: "Moeda", URL: "URL",
  FORMULA: "Fórmula", VINCULO: "Vínculo",
};

export type CampoDoForm = {
  id: string; nome: string; tipoDado: TipoDado; config: ConfigCampo; chaveSistema: string | null; isSystemDefault: boolean;
  obrigatorio: boolean; ativo: boolean; ordem: number;
  visivelNoFormulario: boolean; visivelNoCard: boolean;
};
export type SecaoDoForm = { id: string; nome: string; isSystem: boolean; campos: CampoDoForm[] };

