import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { entrar, novoBoard, sufixo } from "./helpers";

const db = new PrismaClient();
test.afterAll(async () => { await db.fieldDefinition.deleteMany({ where: { nome: { startsWith: "Ambiente " } } }); await db.$disconnect(); });

test("admin cria campo obrigatório só em Bug; criar Bug exige; padrão do sistema oculto por board; backlog", async ({ page }) => {
  const px = "C" + sufixo();
  const nomeCampo = "Ambiente " + px;
  await entrar(page);

  // cria campo (painel lateral) ligado só ao Bug, obrigatório
  await page.goto("/admin/campos");
  await page.getByRole("button", { name: "+ Novo campo" }).click();
  const painel = page.getByRole("dialog", { name: "Novo campo" });
  await painel.getByLabel("Nome do campo *").fill(nomeCampo);
  await painel.getByText("Lista", { exact: true }).click();
  await painel.getByLabel("Itens da lista (um por linha)").fill("Dev\nProd");
  await painel.getByRole("checkbox", { name: "Bug" }).check();
  await painel.getByLabel("Campo obrigatório ao criar o card").check();
  await painel.getByRole("button", { name: "Criar campo" }).click();
  await expect(page.getByRole("rowheader", { name: nomeCampo })).toBeVisible();

  // board novo: campo padrão (Prioridade) aparece e pode ser ocultado
  await novoBoard(page, "Campos " + px, px);
  await page.getByRole("link", { name: "Personalizar" }).click();
  await page.getByRole("link", { name: "Campos do card" }).click();
  await page.getByRole("link", { name: "User Story", exact: true }).click();
  const sw = page.getByRole("switch", { name: "Mostrar Prioridade no formulário" });
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");

  // criar Bug sem o campo → bloqueado com mensagem clara
  await page.goto(page.url().replace(/\/configuracoes.*/, ""));
  await page.getByRole("button", { name: "Novo User Story" }).click();
  await page.getByLabel("Tipo").selectOption("BUG");
  await page.getByLabel("Título *").fill("Bug sem ambiente");
  await page.getByRole("button", { name: "Criar Bug" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText(`Preencha o campo obrigatório: ${nomeCampo}`);
  await page.getByLabel(new RegExp(nomeCampo)).selectOption("Prod");
  await page.getByRole("button", { name: "Criar Bug" }).click();
  await expect(page.getByRole("article").filter({ hasText: "Bug sem ambiente" })).toBeVisible();

  // backlog em árvore
  await page.getByRole("link", { name: "Ver como backlog" }).click();
  await expect(page.getByRole("link", { name: "Bug sem ambiente" })).toBeVisible();
  await page.getByRole("button", { name: "Expandir tudo" }).click();
});
