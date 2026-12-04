export class NaoEncontradoError extends Error {
  status = 404;
}
export class ValidacaoError extends Error {
  status = 422;
}
