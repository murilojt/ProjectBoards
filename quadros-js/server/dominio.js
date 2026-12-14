// Regras de negócio puras (sem I/O): hierarquia, permissões, validação de valores.
export const TIPOS = ["INITIATIVE", "EPIC", "FEATURE", "USER_STORY", "TASK", "BUG"];
export const PAI = { EPIC: "INITIATIVE", FEATURE: "EPIC", USER_STORY: "FEATURE", TASK: "USER_STORY", BUG: "USER_STORY" };
export const NOMES = { INITIATIVE: "Initiative", EPIC: "Epic", FEATURE: "Feature", USER_STORY: "User Story", TASK: "Task", BUG: "Bug" };
export const PAPEIS = ["ADMIN", "MEMBRO", "LEITOR"];
export const CATEGORIAS = ["PENDENTE", "EM_PROGRESSO", "CONCLUIDO"];
export const TIPOS_DADO = ["TEXTO_CURTO", "TEXTO_LONGO", "NUMERO", "DATA", "LISTA", "MULTISSELECAO", "USUARIO", "CHECKBOX", "MOEDA", "URL", "FORMULA"];

export class ErroRegra extends Error {
  constructor(msg, status = 400) { super(msg); this.status = status; }
}

export const podeAdmin = (papel) => papel === "ADMIN";
export const podeEditar = (papel) => papel === "ADMIN" || papel === "MEMBRO";
export function exigirAdmin(u) { if (!podeAdmin(u.papel)) throw new ErroRegra("Somente administradores podem fazer isso.", 403); }
export function exigirEdicao(u) { if (!podeEditar(u.papel)) throw new ErroRegra("Seu perfil (Leitor) não permite alterar dados.", 403); }

/** Valida o pai de um card: tipo permitido pela hierarquia e mesmo board. Bug pode ficar sem pai. */
export function validarPai(tipo, pai, boardId) {
  const esperado = PAI[tipo];
  if (!esperado) { if (pai) throw new ErroRegra(`${NOMES[tipo]} não pode ter item pai.`); return; }
  if (!pai) return;
  if (pai.board_id !== boardId) throw new ErroRegra("O item pai precisa estar no mesmo board.");
  if (pai.tipo !== esperado) throw new ErroRegra(`${NOMES[tipo]} não pode ter ${NOMES[pai.tipo]} como pai.`);
}

const vazio = (v) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

/** Valida e normaliza o valor de um campo. Retorna o valor (ou null para limpar). */
export function normalizarValor(campo, v, idsUsuarios) {
  if (vazio(v)) return null;
  const falha = () => new ErroRegra(`Valor inválido para o campo "${campo.nome}".`);
  switch (campo.tipo) {
    case "TEXTO_CURTO": case "TEXTO_LONGO":
      if (typeof v !== "string" || v.length > 5000) throw falha(); return v;
    case "NUMERO": case "MOEDA":
      if (typeof v !== "number" || !Number.isFinite(v)) throw falha(); return v;
    case "DATA":
      if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + "T00:00:00Z"))) throw falha(); return v;
    case "URL":
      if (typeof v !== "string" || !/^https?:\/\/\S+$/i.test(v)) throw new ErroRegra(`O campo "${campo.nome}" precisa ser uma URL http(s).`); return v;
    case "LISTA":
      if (!campo.opcoes?.includes(v)) throw falha(); return v;
    case "MULTISSELECAO":
      if (!Array.isArray(v) || v.some((x) => !campo.opcoes?.includes(x))) throw falha(); return v;
    case "USUARIO":
      if (!idsUsuarios.has(v)) throw falha(); return v;
    case "CHECKBOX":
      if (typeof v !== "boolean") throw falha(); return v;
    default: throw falha();
  }
}

/** Mensagem de erro dos campos obrigatórios vazios (ou ""). Ignora fórmulas e campos ocultos no board. */
export function faltantes(campos, board, tipo, valores) {
  const falt = [];
  for (const c of campos) {
    if (!c.tipos?.[tipo]?.ativo || c.tipo === "FORMULA" || board.vis?.[c.id]?.form === false) continue;
    if (c.tipos[tipo].obrig && vazio(valores[c.id])) falt.push(c.nome);
  }
  if (!falt.length) return "";
  return falt.length === 1 ? `Preencha o campo obrigatório: ${falt[0]}.` : `Preencha os campos obrigatórios: ${falt.join(", ")}.`;
}
