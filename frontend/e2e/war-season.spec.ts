import { expect, test } from "@playwright/test";

test("abre no período da API e mantém elenco e leituras da semana selecionada", async ({ page }) => {
  const sample = (period: number, tag: string, name: string, decks: number | null, capturedAt: string, dailyPoints: number | null = null) =>
    ({ period, type: "warDay", capturedAt, rosterAt: capturedAt, members: [{ tag, name, decks, dailyPoints }] });
  const season = {
    start: "2026-12-07", latestPeriod: 10,
    closings: {0: [
      {tag:"#A", name:"Primeiro membro", decks:16, medals:1850},
      {tag:"#L", name:"No limite", decks:16, medals:1600},
      {tag:"#M", name:"Abaixo em medalhas", decks:16, medals:1599},
      {tag:"#P", name:"Abaixo em decks", decks:15, medals:1800},
      {tag:"#I", name:"Leitura incompleta", decks:null, medals:1600},
      {tag:"#J", name:"Parcial confirmado", decks:14, medals:null},
      {tag:"#X", name:"Só no resultado oficial", decks:0, medals:0},
    ]},
    days: [
      sample(3, "#A", "Primeiro membro", 0, "2026-12-10T18:00:00Z"),
      sample(4, "#A", "Primeiro membro", 4, "2026-12-12T04:00:00Z", 700),
      sample(6, "#B", "Outro membro", null, "2026-12-14T03:15:00Z"),
      sample(10, "#C", "Novo membro", 2, "2026-12-17T18:20:00Z", 350),
    ],
  };
  season.days[0].members.push({ tag: "#D", name: "Membro recorrente", decks: 2, dailyPoints: null });
  season.days[1].members.push({ tag: "#D", name: "Membro recorrente", decks: 0, dailyPoints: 0 });
  await page.route("**/api/auth/me", r => r.fulfill({json:{username:"teste",roles:["ADMIN"]}}));
  await page.route("**/api/clan/members", r => r.fulfill({json:[{tag:"#P",name:"Nome atualizado"}]}));
  await page.route("**/api/wars/season", r => r.fulfill({json:season}));
  await page.goto("/guerra-de-hoje");
  await expect(page.getByRole("button", {pressed:true})).toContainText("17/12");
  await expect(page.getByRole("link",{name:"Novo membro"})).toBeVisible();
  const cards = page.locator(".war-today-groups > section");
  await expect(cards.locator("h2")).toHaveText([/Concluíram os ataques/, /Uso parcial de decks/, /Nenhum ataque observado/]);
  await expect(cards.nth(1).getByRole("columnheader")).toHaveText(["Membro","Pontos","Decks"]);
  await expect(cards.nth(1).getByRole("cell")).toHaveText(["350","2 / 4"]);
  const tops = await cards.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
  if (test.info().project.name === "desktop") expect(new Set(tops).size).toBe(1);
  else expect(tops[2]).toBeGreaterThan(tops[1]);
  const summary = page.getByText("Resumo semanal por membro");
  await summary.click();
  const current = page.locator(".season-matrix").getByRole("row", {name:/Novo membro/});
  const official = page.getByRole("checkbox", {name:/no fechamento oficial/});
  await expect(official).toBeDisabled();
  await expect(current).toContainText("Aguardando resultado");
  await expect(current).toContainText("2/4 até 15h20");
  await expect(current.locator(".season-cell-points")).toHaveText("350 pts");
  await expect(current.locator(".season-week-counts")).toContainText("0 sem leitura");
  await expect(current.getByRole("cell", {name:"Próximo período"})).toHaveCount(3);
  await summary.click();
  await page.getByLabel("Semana da temporada").selectOption("0");
  await expect(page.getByRole("button",{pressed:true})).toContainText("13/12");
  await page.getByRole("button",{name:/sexta.*11\/12/i}).click();
  await expect(cards.first().getByRole("cell")).toHaveText(["700","4 / 4"]);
  await expect(cards.nth(2).getByRole("cell")).toHaveText(["0","0 / 4"]);
  await page.getByRole("button",{name:/quinta.*10\/12/i}).click();
  await expect(page.getByRole("link",{name:"Primeiro membro"})).toBeVisible();
  await expect(cards.nth(1).getByRole("cell",{name:"Pontos indisponíveis"})).toHaveText("—");
  await page.getByText("Resumo semanal por membro").click();
  const matrix = page.locator(".season-matrix table");
  await expect(matrix.getByRole("row",{name:/Primeiro membro/})).toContainText("0/4 até 15h00");
  await expect(matrix).toContainText("4/4 até 01h00 de 12/12");
  await expect(matrix.getByRole("row",{name:/Outro membro/})).toContainText("Sem leitura");
  await expect(matrix.getByRole("row",{name:/Membro recorrente/}).locator(".season-cell-points")).toHaveText(["— pts","0 pts"]);
  await expect(matrix.getByRole("row",{name:/Primeiro membro/}).locator(".season-cell-points")).toHaveText(["— pts","700 pts"]);
  await expect(matrix.getByRole("row",{name:/Primeiro membro/})).toContainText("1.850 medalhas");
  await expect(matrix.getByRole("row",{name:/Outro membro/})).toContainText("Sem registro individual");
  await expect(matrix.getByRole("row",{name:/Só no resultado oficial/})).toContainText("0 medalhas");
  const counts = matrix.getByRole("row",{name:/Primeiro membro/}).locator(".season-week-counts");
  await expect(counts).toContainText("1 com 4 decks");
  await expect(counts).toContainText("1 com zero");
  await expect(counts).toContainText("2 sem leitura");
  await expect(matrix).not.toContainText("Novo membro");
  await expect(official).not.toBeChecked();
  await official.check();
  await expect(matrix.locator("tbody th")).toHaveText([
    "Abaixo em decks", "Abaixo em medalhas", "Parcial confirmado", "Só no resultado oficial",
  ]);
  const reason = page.getByLabel("Meta que faltou");
  await expect(reason.locator("option")).toHaveText([
    "Qualquer meta (4)", "Só decks (1)", "Só medalhas (1)", "Decks e medalhas (1)", "Abaixo em uma meta · outra sem leitura (1)",
  ]);
  await reason.selectOption("both");
  await expect(matrix.locator("tbody th")).toHaveText(["Só no resultado oficial"]);
  await reason.selectOption("");
  const currentOnly = page.getByRole("checkbox", {name:"Somente membros atuais"});
  await currentOnly.check();
  await expect(matrix.locator("tbody th")).toHaveText(["Abaixo em decks"]);
  await expect(reason.locator("option").first()).toHaveText("Qualquer meta (1)");
  await currentOnly.uncheck();
  const filter = page.getByRole("checkbox", {name: "Uso parcial ou zero decks em 2 ou mais dias"});
  await filter.check();
  await expect(page.getByText("Nenhum membro nesta seleção com resultado oficial abaixo das metas.")).toBeVisible();
  await official.uncheck();
  await expect(matrix.locator("tbody tr")).toHaveCount(1);
  await expect(matrix.locator("tbody tr")).toContainText("Membro recorrente");
  await expect(matrix.locator("tbody tr")).toContainText("2 sem leitura");
  await page.getByLabel("Semana da temporada").selectOption("1");
  await expect(page.getByText(/Nenhum membro com uso parcial ou zero/)).toBeVisible();
  await filter.uncheck();
  await expect(matrix.locator("tbody tr")).toContainText("Novo membro");
  await page.getByLabel("Semana da temporada").selectOption("0");
  await page.getByRole("button",{name:/sábado.*12\/12/i}).click();
  await expect(page.getByText("Sem coleta registrada neste dia.")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
