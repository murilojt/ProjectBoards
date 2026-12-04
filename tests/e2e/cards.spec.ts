import { expect, test } from "@playwright/test";
import { entrar, novoBoard, sufixo } from "./helpers";

test("hierarquia completa pelo card, contadores, nível e detalhe", async ({ page }) => {
  const px = "H" + sufixo();
  await entrar(page);
  await novoBoard(page, "Hierarquia " + px, px);

  // Epic
  await page.getByRole("button", { name: "Nível do board" }).click();
  await page.getByRole("option", { name: /Epics/ }).click();
  await page.getByRole("button", { name: "Novo Epic" }).click();
  await page.getByLabel("Título *").fill("Epic A");
  await page.getByRole("button", { name: "Criar Epic" }).click();
  const cardEpic = page.getByRole("article").filter({ hasText: "Epic A" });
  await expect(cardEpic).toBeVisible();

  // Feature pelo card do Epic
  await cardEpic.getByRole("button", { name: "Adicionar Feature" }).click();
  await page.getByLabel("Título *").fill("Feature A");
  await page.getByRole("button", { name: "Criar Feature" }).click();
  await expect(cardEpic.getByRole("button", { name: "Features: 0 de 1 concluídos" })).toBeVisible();

  // Story pelo card da Feature
  await page.getByRole("button", { name: "Nível do board" }).click();
  await page.getByRole("option", { name: /Features/ }).click();
  const cardFeat = page.getByRole("article").filter({ hasText: "Feature A" });
  await expect(cardFeat.getByText("Epic A")).toBeVisible();
  await cardFeat.getByRole("button", { name: "Adicionar User Story" }).click();
  await page.getByLabel("Título *").fill("Story A");
  await page.getByRole("button", { name: "Criar User Story" }).click();

  // Task e Bug pelo card da Story
  await page.getByRole("button", { name: "Nível do board" }).click();
  await page.getByRole("option", { name: /User Stories/ }).click();
  const cardStory = page.getByRole("article").filter({ hasText: "Story A" });
  await cardStory.getByRole("button", { name: "Adicionar Task / Bug" }).click();
  await page.getByLabel("Título *").fill("Task A");
  await page.getByRole("button", { name: "Criar Task" }).click();
  await cardStory.getByRole("button", { name: "Adicionar Task / Bug" }).click();
  await page.getByLabel("Tipo").selectOption("BUG");
  await page.getByLabel("Título *").fill("Bug A");
  await page.getByRole("button", { name: "Criar Bug" }).click();
  await expect(cardStory.getByRole("button", { name: "Tasks: 0 de 1 concluídos" })).toBeVisible();
  await expect(cardStory.getByRole("button", { name: "Bugs: 0 de 1 concluídos" })).toBeVisible();

  // checkbox conclui a task e muda contador
  await cardStory.getByRole("checkbox", { name: "Concluir Task A" }).click();
  await expect(cardStory.getByRole("button", { name: "Tasks: 1 de 1 concluídos" })).toBeVisible();

  // detalhe: trilha, progresso, comentário e histórico
  await cardStory.getByRole("button", { name: "Story A" }).first().click();
  const modal = page.getByRole("dialog", { name: "Título" }).or(page.locator("dialog[open]").last());
  await expect(modal.getByRole("navigation", { name: "Hierarquia" })).toContainText("Epic A");
  await expect(modal.getByRole("navigation", { name: "Hierarquia" })).toContainText("Feature A");
  await expect(modal.getByText("1 de 2 concluídos")).toBeVisible();
  await modal.getByLabel("Comentário").fill("Olá time");
  await modal.getByRole("button", { name: "Comentar" }).click();
  await expect(modal.getByText("Olá time")).toBeVisible();
  await modal.getByRole("tab", { name: "Histórico" }).click();
  await expect(modal.getByText(/criou o card/)).toBeVisible();
});
