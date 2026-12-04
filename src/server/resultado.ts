export type Resultado<T = undefined> = { ok: true; dados?: T } | { ok: false; erro: string };
