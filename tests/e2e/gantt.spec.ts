import { expect, test } from "@playwright/test";
import { entrar, novoBoard, sufixo } from "./helpers";

test("Gantt: definir datas, datas derivadas e destaque", async ({ page }) => {
  const px = "G" + sufixo();
  await entrar(page);
  await novoBoard(page, "Gantt " + px, px);
  await page.getByRole("button", { name: "Nível do board" }).click();
  await page.getByRole("option", { name: /Epics/ }).click();
  await page.getByRole("button", { name: "Novo Epic" }).click();
  await page.getByLabel("Título *").fill("Epic G");
  await page.getByRole("button", { name: "Criar Epic" }).click();
  const cardEpic = page.getByRole("article").filter({ hasText: "Epic G" });
  await cardEpic.getByRole("button", { name: "Adicionar Feature" }).click();
  await page.getByLabel("Título *").fill("Feature G");
  await page.getByRole("button", { name: "Criar Feature" }).click();
  await page.getByRole("button", { name: "Nível do board" }).click();
  await page.getByRole("option", { name: /Features/ }).click();
  await page.getByRole("article").filter({ hasText: "Feature G" }).getByRole("button", { name: "Adicionar User Story" }).click();
  await page.getByLabel("Título *").fill("Story G");
  await page.getByRole("button", { name: "Criar User Story" }).click();

  await page.getByRole("tab", { name: "Gantt" }).click();
  await expect(page.getByTestId("gantt")).toBeVisible();
  await page.getByRole("button", { name: "Projeto (Feature)" }).click();
  await expect(page.getByText("Story G")).toBeVisible();
  await page.getByRole("button", { name: "definir datas" }).last().click();
  await expect(page.getByRole("img", { name: /Story G: \d\d\/\d\d → \d\d\/\d\d/ })).toBeVisible();

  await page.getByRole("button", { name: "Epics e Features" }).click();
  await expect(page.getByRole("img", { name: /Feature G|Epic G/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "Trimestre" }).click();
  await page.getByRole("button", { name: "Recolher tudo" }).click();
  await page.getByRole("button", { name: "Hoje" }).click();
});
