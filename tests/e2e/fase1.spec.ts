import { expect, test } from "@playwright/test";

const email = process.env.ADMIN_EMAIL ?? "admin@exemplo.com";
const senha = process.env.ADMIN_SENHA ?? "troque-esta-senha";

test("login recusa senha errada e aceita a correta", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("errada");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("E-mail ou senha incorretos.");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /Olá/ })).toBeVisible();
});

test("rota protegida redireciona ao login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar/);
});

test("admin cria board, vê colunas padrão e adiciona coluna com WIP", async ({ page }) => {
  const prefixo = "E" + Math.random().toString(36).slice(2, 5).replace(/[0-9]/g, "x").toUpperCase();
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /Olá/ })).toBeVisible();
  await page.goto("/boards/novo");
  await page.getByLabel("Nome", { exact: true }).fill("Board " + prefixo);
  await page.getByLabel("Prefixo dos IDs").fill(prefixo);
  await page.getByRole("button", { name: "Criar board" }).click();
  for (const n of ["A fazer", "Em andamento", "Em revisão", "Homologação", "Concluído"]) {
    await expect(page.getByRole("region", { name: n })).toBeVisible();
  }
  await page.getByRole("link", { name: "Personalizar" }).click();
  await page.getByRole("link", { name: "Colunas e fluxo" }).click();
  const novo = page.locator("form", { hasText: "Adicionar coluna" });
  await novo.getByLabel("Nome da coluna").fill("Bloqueado");
  await novo.getByLabel("Limite de WIP").fill("2");
  await novo.getByRole("button", { name: "+ Adicionar coluna" }).click();
  await expect(page.getByLabel("Nome da coluna").nth(5)).toHaveValue("Bloqueado");
});
