import { test, expect } from "@playwright/test";
import { report } from "./weekly-review-fixtures";
const rows = (page: import("@playwright/test").Page) =>
  page
    .locator(".review-table > table > tbody > tr")
    .filter({ has: page.locator("button[aria-expanded]") });
test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me")
      return route.fulfill({ json: { username: "lider", roles: ["ADMIN"] } });
    if (path === "/api/auth/csrf")
      return route.fulfill({
        json: { headerName: "X-CSRF-TOKEN", token: "test-token" },
      });
    if (path === "/api/leadership/weekly-review/decisions")
      return route.fulfill({ json: [] });
    if (path === "/api/leadership/weekly-review")
      return route.fulfill({ json: report });
    if (path === "/api/leadership/notes/active")
      return route.fulfill({
        json: {
          generatedAt: report.generatedAt,
          timezone: report.timezone,
          notes: [],
        },
      });
    return route.fulfill({ status: 404, json: { detail: "Sem registro" } });
  });
});

test("tabela ordenável, filtros de histórico e detalhes", async ({
  page,
}, info) => {
  await page.goto("/expulsoes");
  await expect(rows(page)).toHaveCount(4);
  await page.getByLabel("Critério de revisão").selectOption("twoBelow");
  await expect(rows(page)).toHaveCount(2);
  await expect(
    page.getByRole("columnheader", { name: "Penúltima encerrada" }),
  ).toBeVisible();
  await expect(rows(page).filter({ hasText: "Viagem avisada" })).toContainText(
    "Conferir vínculo",
  );
  const eligible = page.getByLabel("Exigir vínculo comprovado nas duas");
  await expect(eligible).not.toBeChecked();
  await eligible.check();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Duas regras");
  await eligible.uncheck();
  await expect(rows(page)).toHaveCount(2);
  await page.getByLabel("Critério de revisão").selectOption("two");
  await expect(rows(page)).toHaveCount(1);
  await page.getByLabel("Critério de revisão").selectOption("zeroDonations");
  await expect(rows(page)).toHaveCount(1);
  await page.getByLabel("Critério de revisão").selectOption("new");
  await expect(rows(page)).toContainText("Viagem avisada");
  await page.getByRole("button", { name: "Mostrar todos" }).click();
  await page.getByLabel("Filtrar revisão").selectOption("INSUFFICIENT");
  await expect(rows(page)).toContainText("Sem registro");
  await page.getByRole("button", { name: "Mostrar todos" }).click();
  await page
    .getByRole("button", { name: "Atual · parcial ↕", exact: true })
    .click();
  await expect(rows(page).last()).toContainText("Sem registro");
  await page
    .getByRole("button", { name: "Atual · parcial ↑", exact: true })
    .click();
  await expect(rows(page).first()).toContainText("No limite");
  await page.getByRole("button", { name: /^\d+\. Duas regras$/ }).click();
  await expect(
    page.getByRole("heading", {
      name: "Histórico oficial disponível até o recorte",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Entrada, saída e reingressos" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Histórico de doações" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `test-results/weekly-review-${info.project.name}.png`,
    fullPage: true,
  });
});
test("notas e decisões continuam auditáveis e filtros refletem a decisão", async ({
  page,
}) => {
  const history: Record<string, unknown>[] = [];
  await page.route("**/api/leadership/weekly-review/decisions?*", (route) =>
    route.fulfill({ json: history }),
  );
  await page.route("**/api/leadership/weekly-review/decisions/*", (route) => {
    const body = route.request().postDataJSON();
    expect(body.expectedRevision).toBe(history[0]?.revision || 0);
    const decision = {
      ...body,
      revision: history.length + 1,
      playerTag: "#BOTH",
      createdAt: report.generatedAt,
      createdBy: "lider",
    };
    history.unshift(decision);
    return route.fulfill({ json: decision });
  });
  await page.goto("/expulsoes");
  await page.getByRole("button", { name: /^\d+\. Duas regras$/ }).click();
  const form = page.getByRole("region", { name: "Decisão da revisão semanal" });
  await form.getByLabel("Decisão", { exact: true }).selectOption("WAIT");
  await form.getByLabel("Motivo da decisão").fill("Aguardando justificativa.");
  await form.getByRole("button", { name: "Salvar decisão" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Decisão registrada" }),
  ).toBeVisible();
  await page.getByLabel("Critério de revisão").selectOption("wait");
  await expect(rows(page)).toHaveCount(1);
  await form.getByLabel("Decisão", { exact: true }).selectOption("DISMISS");
  await form
    .getByLabel("Motivo da decisão")
    .fill("Histórico revisado individualmente.");
  await form.getByRole("button", { name: "Salvar decisão" }).click();
  await expect(rows(page)).toHaveCount(0);
  await page.getByLabel("Critério de revisão").selectOption("dismissed");
  await expect(rows(page)).toHaveCount(1);
  await page.getByLabel("Critério de revisão").selectOption("reviewed");
  await expect(rows(page)).toHaveCount(1);
  await form
    .getByText("Histórico de decisões desta semana (2)", { exact: true })
    .click();
  await expect(
    form.getByText("Aguardando justificativa.", { exact: true }),
  ).toBeVisible();
  await page
    .getByText("Registrar justificativa para esta revisão", { exact: true })
    .click();
  await expect(page.getByLabel("Motivo informado pelo membro")).toBeVisible();
});
test("recortes antigos e falhas não viram zero", async ({ page }) => {
  await page.route("**/api/leadership/weekly-review?week=*", (route) =>
    route.fulfill({
      json: {
        ...report,
        phase: "CLOSED",
        membersFresh: false,
        riverFresh: false,
        collectionEnabled: false,
        members: [],
      },
    }),
  );
  await page.goto("/expulsoes");
  await page
    .getByLabel("Semana da revisão", { exact: true })
    .fill("2026-10-05");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "coleta automática está desativada" }),
  ).toBeVisible();
  const warning = page.getByText("Corrida sem coleta válida na última hora do recorte.");
  await expect(warning).toBeHidden();
  await page.getByText("Coleta incompleta", {exact: true}).click();
  await expect(warning).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(
    page.getByText(
      "Sem elenco coletado para este recorte. Consulte as coletas.",
    ),
  ).toBeVisible();
});
test("falha das decisões bloqueia escrita", async ({ page }) => {
  await page.route("**/api/leadership/weekly-review/decisions?*", (route) =>
    route.fulfill({ status: 403, json: { detail: "Indisponível" } }),
  );
  await page.goto("/expulsoes");
  await expect(page.getByLabel("Filtrar andamento")).toBeDisabled();
  await page.getByRole("button", { name: /^\d+\. Duas regras$/ }).click();
  await expect(
    page.getByRole("button", { name: "Salvar decisão" }),
  ).toHaveCount(0);
});
test("consulta não solicita dados privados", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({ json: { username: "consulta", roles: ["VIEWER"] } }),
  );
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/leadership/")) requests++;
  });
  await page.goto("/expulsoes");
  await expect(
    page.getByText(
      "Esta revisão e as justificativas são reservadas à liderança.",
    ),
  ).toBeVisible();
  expect(requests).toBe(0);
});

test("combina grupo e critério e consulta a segunda-feira da data escolhida", async ({ page }) => {
  await page.goto("/expulsoes");
  const semana = page.getByLabel("Semana da revisão", {exact:true});
  await expect(semana).toHaveValue(report.week);
  const request = page.waitForRequest(r => new URL(r.url()).pathname === "/api/leadership/weekly-review" && new URL(r.url()).searchParams.get("week") === "2026-10-05");
  await semana.fill("2026-10-11");
  await request;
  await expect(semana).toHaveValue("2026-10-05");
  await page.getByLabel("Filtrar revisão").selectOption("FOLLOW");
  await page.getByLabel("Critério de revisão").selectOption("twoBelow");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Viagem avisada");
  const group = page.getByRole("button", { name: "1 Acompanhar" });
  await expect(group).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button", { name: "Remover filtro: Acompanhar" }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByLabel("Critério de revisão")).toHaveValue("twoBelow");
  await page.getByRole("button", { name: "Remover filtro: Duas guerras abaixo da meta" }).click();
  await expect(rows(page)).toHaveCount(4);
});

test("abre a revisão pelo filtro de doações na semana e no membro confirmados", async ({page}) => {
  const {report: analytics} = await import("./fixtures");
  await page.route("**/api/analytics", route => route.fulfill({json: {...analytics, week: report.week}}));
  await page.goto("/membros/doacoes");
  await page.getByLabel("Duas semanas completas com zero doações").check();
  await expect(page.getByRole("link", {name: "Abrir revisão"})).toHaveCount(1);
  await page.getByRole("link", {name: "Abrir revisão"}).click();
  await expect(page.getByLabel("Semana da revisão", {exact: true})).toHaveValue(report.week);
  await expect(page.getByLabel("Critério de revisão")).toHaveValue("zeroDonations");
  await expect(page.getByLabel("Buscar na revisão")).toHaveValue("#BOTH");
  await expect(page.getByRole("button", {name: /Duas regras$/})).toHaveAttribute("aria-expanded", "true");
});

test("histórico individual alterna 2, 4 e 6 guerras e mantém o período ao trocar de membro", async ({page}) => {
  const sample = structuredClone(report);
  const context = sample.members[0].participation!;
  context.wars = [
    [1600, 16], [0, null], [null, 0], [1700, 16], [900, 16], [null, null], [2200, 16],
  ].map(([points, decks], index) => ({
    ...context.wars[0], id: index + 1, points, decks,
    publishedAt: new Date(Date.parse(context.wars[0].publishedAt) - index * 7 * 86400000).toISOString(),
  }));
  await page.route("**/api/leadership/weekly-review", route => route.fulfill({json: sample}));
  await page.goto("/expulsoes");
  await page.getByRole("button", {name: /^\d+\. Duas regras$/}).click();
  const period = page.getByRole("group", {name: "Guerras encerradas no histórico"});
  const historyRows = page.getByRole("table", {name: "Guerras encerradas do membro"}).locator("tbody tr");
  await expect(period.getByRole("button", {name: "4 guerras"})).toHaveAttribute("aria-pressed", "true");
  await expect(historyRows).toHaveCount(4);
  await expect(page.getByText(/Meta de 1.600 pontos em 2 de 3 com leitura · 16 decks em 2 de 3/)).toBeVisible();
  await period.getByRole("button", {name: "2 guerras"}).click();
  await expect(historyRows).toHaveCount(2);
  await expect(historyRows.last()).toContainText("Sem leitura");
  await expect(page.getByText(/Meta de 1.600 pontos em 1 de 2 com leitura · 16 decks em 1 de 1/)).toBeVisible();
  await period.getByRole("button", {name: "6 guerras"}).click();
  await expect(historyRows).toHaveCount(6);
  await expect(page.getByText(/Meta de 1.600 pontos em 2 de 4 com leitura · 16 decks em 3 de 4/)).toBeVisible();
  await page.getByRole("button", {name: /^\d+\. Viagem avisada$/}).click();
  await expect(period.getByRole("button", {name: "6 guerras"})).toHaveAttribute("aria-pressed", "true");
  await expect(historyRows).toHaveCount(2);
  await expect(page.getByText(/Histórico disponível: 2 de 6 guerras/)).toBeVisible();
  await page.getByRole("button", {name: /^\d+\. Sem registro$/}).click();
  await expect(page.getByText("Sem guerras oficiais disponíveis até este recorte.")).toBeVisible();
});

test("Semana atual abre a segunda-feira desta semana em São Paulo", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-31T01:30:00Z"));
  await page.route("**/api/leadership/weekly-review?week=2026-12-28", route =>
    route.fulfill({json: {...report, week: "2026-12-28", phase: "LIVE"}}));
  await page.goto("/expulsoes?week=2026-12-21");
  await page.getByRole("button", {name: "Semana atual", exact: true}).click();
  await expect(page).toHaveURL(/week=2026-12-28/);
  await expect(page.getByText("Prévia em atualização · semana de 28/12/2026")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Semana da revisão", {exact:true})).toHaveValue("2026-12-28");
});

test("abre a última atividade pela tag dentro da revisão histórica", async ({page}) => {
  const stamp = "2026-10-22T01:04:00Z";
  const period = {from:stamp, to:stamp, basis:"MEMBER_SNAPSHOT"};
  await page.route("**/api/analytics/players/%23BOTH", r => r.fulfill({json:{
    name:"Duas regras", currentMember:true, tag:"#BOTH", metrics:{
      offlineDays:{value:10, period}, lastKnownActivity:{value:"2026-10-12T00:59:00Z", period},
    },
  }}));
  await page.goto("/expulsoes?week=2026-10-12&membro=%23BOTH");
  await page.getByText("Ver atividade atual", {exact:true}).click();
  const reading = page.getByRole("region", {name:"Última leitura de Duas regras"});
  await expect(reading).toContainText("10d 0h 5min");
  await expect(reading).toContainText("21/10/2026");
  await expect(page.getByLabel("Semana da revisão", {exact:true})).toHaveValue("2026-10-12");
});
