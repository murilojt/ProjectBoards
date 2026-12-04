import { expect, type Page } from "@playwright/test";
export const email = process.env.ADMIN_EMAIL ?? "admin@exemplo.com";
export const senha = process.env.ADMIN_SENHA ?? "troque-esta-senha";
export async function entrar(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /Olá/ })).toBeVisible();
}
export async function novoBoard(page: Page, nome: string, prefixo: string) {
  await page.goto("/boards/novo");
  await page.getByLabel("Nome", { exact: true }).fill(nome);
  await page.getByLabel("Prefixo dos IDs").fill(prefixo);
  await page.getByRole("button", { name: "Criar board" }).click();
  await expect(page.getByRole("heading", { name: nome })).toBeVisible();
}
export const sufixo = () => Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 3).toUpperCase().padEnd(3, "X");
