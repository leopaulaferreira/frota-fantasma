import { report as weeklyReviewReport } from "./weekly-review-fixtures";
import { test, expect } from "@playwright/test";
import { report, players, rules, evaluation, award, metric } from "./fixtures";
test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = decodeURIComponent(url.pathname);
    let result: unknown;
    const paged = (items: unknown[], total = items.length) => ({
      items,
      page: Number(url.searchParams.get("page") || 0),
      size: 20,
      totalElements: total,
    });
    if (path === "/api/auth/me")
      result = { username: "lider", roles: ["ADMIN"] };
    else if (path === "/api/auth/csrf")
      result = { headerName: "X-CSRF-TOKEN", token: "test-csrf" };
    else if (path === "/api/auth/login" || path === "/api/auth/logout")
      result = { authenticated: true };
    else if (path === "/api/operations")
      result = {
        generatedAt: report.generatedAt,
        collectionEnabled: true,
        sources: [
          {
            name: "MEMBERS",
            lastSuccess: report.generatedAt,
            ageSeconds: 60,
            expectedIntervalSeconds: 1800,
            stale: false,
            failuresLast24Hours: 0,
            latest: { status: "SUCCESS" },
          },
          {
            name: "RIVER",
            lastSuccess: null,
            ageSeconds: null,
            expectedIntervalSeconds: 900,
            stale: true,
            failuresLast24Hours: 2,
            latest: { status: "FAILED", errorCode: "UPSTREAM_UNAVAILABLE" },
          },
        ],
      };
    else if (path === "/api/imports/royaleapi") result = paged([]);
    else if (path === "/api/collections")
      result = paged([
        {
          id: "run-1",
          kind: "MEMBERS",
          status: "SUCCESS",
          startedAt: report.generatedAt,
          completedAt: report.generatedAt,
          recordCount: 42,
          errorCode: null,
        },
      ]);
    else if (path === "/api/leadership/notes/active") result = { generatedAt: report.generatedAt, timezone: "America/Sao_Paulo", notes: [] };
    else if (path.startsWith("/api/leadership/players/") && path.endsWith("/notes")) result = paged([]);
    else if (path === "/api/leadership/weekly-review") result = {
      week: report.week, phase: "LIVE", membersFresh: true, riverFresh: true,
      rosterComplete: true, members: [{ status: "REVIEW" }, { status: "CLEAR" }],
    };
    else if (path === "/api/analytics") result = report;
    else if (path.startsWith("/api/analytics/players/"))
      result = players.find((p) => path.endsWith(p.tag));
    else if (path === "/api/legendary-awards") result = { enabled: true, official: false, recordSource: "OBSERVED", recordEra: "test", nextCollectionAt: "2026-11-30T09:00:00Z", weeks: [], page: 0, totalWeeks: 0, result: null };
    else if (path === "/api/recommendations/automation") result = { enabled: true, schedule: "Segunda-feira às 06h", timezone: "America/Sao_Paulo", closingWeek: report.week, pending: false };
    else if (path === "/api/recommendations/rules") result = rules;
    else if (path === "/api/recommendations/rules/history") result = paged([]);
    else if (path === "/api/recommendations/evaluations")
      result =
        route.request().method() === "POST" ? evaluation : paged([evaluation]);
    else if (path === "/api/recommendations/evaluations/eval-1")
      result = evaluation;
    else if (path === "/api/immortal-season") result = {currentSeason:null, publishedSeasons:[], sections: [], selected: null};
    else if (path === "/api/recommendations/awards/recipients") result = [];
    else if (path === "/api/recommendations/awards/history" || path.endsWith("/awards")) result = paged([award]);
    else if (
      path.startsWith("/api/recommendations/players/") &&
      path.endsWith("/history")
    )
      result = paged([
        {
          evaluationId: "eval-1",
          createdAt: report.generatedAt,
          week: report.week,
          status: "MANTER",
          evidence: players[0],
        },
      ]);
    else if (path.endsWith("/events"))
      result = paged([
        {
          id: 1,
          type: "JOIN",
          observedAt: report.generatedAt,
          previousRole: null,
          currentRole: "member",
        },
      ]);
    else if (path.endsWith("/history"))
      result = paged([
        {
          capturedAt: report.generatedAt,
          trophies: 10000,
          donations: 240,
          apiLastSeen: report.generatedAt,
          role: "member",
        },
      ]);
    else if (path === "/api/wars")
      result = paged(
        (url.searchParams.get("page") === "1"
          ? [players[0].wars[5]]
          : players[0].wars.slice(0, 5)
        ).map((w) => ({ ...w, id: w.warId })),
        21,
      );
    else if (/^\/api\/wars\/\d+$/.test(path)) {
      const w = players[0].wars.find((w) => path.endsWith("/" + w.warId))!;
      result = {
        war: { ...w, id: w.warId, capturedAt: report.generatedAt },
        participants: players.map((p, i) => ({
          playerTag: p.tag,
          name: p.name,
          contribution: 3200 - i * 200,
          decksUsed: 16 - i,
        })),
      };
    } else if (path === "/api/wars/current")
      result = {
        snapshot: {
          capturedAt: report.generatedAt,
          state: "warDay",
          periodType: "warDay",
        },
        race: {
          clan: {
            name: "Frota Fantasma",
            participants: players.map((p) => ({
              tag: p.tag,
              name: p.name,
              fame: 1600,
              decksUsed: 8,
              decksUsedToday: 4,
            })),
          },
        },
      };
    else if (path === "/api/collections/sync")
      result = [
        { kind: "MEMBERS", status: "SUCCESS", errorCode: null },
        {
          kind: "WAR_LOG",
          status: "FAILED",
          errorCode: "UPSTREAM_UNAVAILABLE",
        },
      ];
    else
      return route.fulfill({
        status: 404,
        json: { detail: "Ainda não há dados para esta consulta." },
      });
    await route.fulfill({ json: result });
  });
});
test("dashboard e investigação completa de membro", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Desempenho da Frota Fantasma" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator(".banner-ghost, .award-character")
        .evaluateAll(
          (images) =>
            images.length === 5 &&
            images.every(
              (image) =>
                (image as HTMLImageElement).complete &&
                (image as HTMLImageElement).naturalWidth > 0,
            ),
        ),
    )
    .toBe(true);
  if (info.project.name === "desktop") {
    const banner = page.locator(".fleet-banner");
    await banner.hover({ position: { x: 60, y: 60 } });
    await expect.poll(() => banner.evaluate(el => el.style.getPropertyValue("--art-x"))).not.toBe("");
    await page.mouse.move(0, 0);
    await expect.poll(() => banner.evaluate(el => el.style.getPropertyValue("--art-x"))).toBe("");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await banner.hover({ position: { x: 100, y: 100 } });
    await expect.poll(() => banner.evaluate(el => el.style.getPropertyValue("--art-x"))).toBe("");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.mouse.move(0, 0);
  }
  await page.getByText(/Análise calculada em/).click();
  await expect(page.getByText("Dentro do intervalo esperado", { exact: true })).toBeVisible();
  await expect(page.getByText("Sem coleta bem-sucedida registrada", { exact: true })).toBeVisible();
  await page.getByText(/Análise calculada em/).click();
  await expect(page.locator(".overview > .metrics > .metric")).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({
    path: "test-results/dashboard-" + info.project.name + ".png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "Membros", exact: true }).click();
  await page.getByLabel("Buscar membro").fill("Maré");
  await page.getByRole("link", { name: /Maré Negra/ }).click();
  await expect(
    page.getByRole("heading", { name: "Maré Negra", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Guerras", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Histórico completo.*6/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Temporada 137 · seção -2" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Todas as métricas" }).click();
  const missing = page
    .locator(".metric")
    .filter({ hasText: "Utilização real de decks (%)" });
  await missing.getByRole("button").click();
  await expect(page.getByRole("dialog")).toContainText(
    "A API não fornece a capacidade individual",
  );
  await page.getByRole("button", { name: "Fechar explicação" }).click();
  await page.getByRole("button", { name: "Doações", exact: true }).click();
  await expect(
    page.getByText("Resets detectados", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Linha do tempo" }).click();
  await expect(
    page.getByRole("heading", { name: "Avaliações e alterações de status" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Ver evidências congeladas" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Premiações", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Mestre da Guerra" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Visão geral", exact: true }).click();
  await page.screenshot({
    path: "test-results/profile-" + info.project.name + ".png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("guerras anteriores, paginação e comparação alinhada", async ({
  page,
}) => {
  await page.goto("/guerras/1");
  await expect(
    page.getByRole("heading", { name: "Guerras do clã" }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("combobox", { name: "Guerra selecionada", exact: true }).selectOption("6");
  await expect(page).toHaveURL(/guerras\/6/);
  await page.goto("/comparar?tags=%23P01");
  await page.getByLabel("Adicionar membro").selectOption("#P03");
  await expect(
    page.getByRole("columnheader", { name: "Maré Negra" }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Brisa" }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Guerra a guerra" }),
  ).toBeVisible();
  await expect(page.getByText("Dados insuficientes").first()).toBeVisible();
});
test("avaliações explícitas, evidências congeladas e coleta parcial", async ({
  page,
}) => {
  await page.goto("/recomendacoes?tipo=avaliacoes");
  await page.getByRole("button", { name: "Registrar avaliação" }).click();
  await page.getByRole("link", { name: "Consultar evidências →" }).click();
  await expect(
    page.getByRole("heading", { name: "Detalhes da avaliação" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Atualizar dados" }).click();
  await expect(page.getByRole("status")).toContainText("WAR_LOG: FAILED");
});
test("regras validam pesos e preservam expectedVersion", async ({ page }) => {
  let body: Record<string, unknown> | undefined;
  await page.route("**/api/recommendations/rules", async (route) => {
    if (route.request().method() === "POST") {
      body = route.request().postDataJSON();
      await route.fulfill({ json: rules });
    } else await route.fulfill({ json: rules });
  });
  await page.goto("/regras");
  await page.getByLabel("Peso • guerras (%)").fill("44");
  await page.getByLabel("Motivo da alteração").fill("Ajuste de teste");
  await expect(
    page.getByRole("button", { name: "Salvar nova versão" }),
  ).toBeDisabled();
  await page.getByLabel("Peso • guerras (%)").fill("45");
  await page.getByRole("button", { name: "Salvar nova versão" }).click();
  await expect.poll(() => body?.reason).toBe("Ajuste de teste");
  expect(body?.expectedVersion).toBeNull();
});
test("erro recuperável e estado vazio sem números fabricados", async ({ page }, info) => {
  let fail = true;
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/analytics", async (route) => {
    await ready;
    return fail
      ? route.fulfill({ status: 503, json: { detail: "Fonte temporariamente indisponível." } })
      : route.fulfill({ json: { ...report, players: [] } });
  });
  await page.goto("/membros");
  await expect(page.getByRole("status")).toContainText("Carregando registros");
  await page.screenshot({path:`test-results/state-loading-${info.project.name}.png`,fullPage:true});
  release();
  await expect(page.getByRole("alert")).toContainText("Fonte temporariamente indisponível");
  await page.screenshot({path:`test-results/state-error-${info.project.name}.png`,fullPage:true});
  fail = false;
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByText("Nenhum membro corresponde aos filtros.")).toBeVisible();
  await page.screenshot({path:`test-results/state-empty-${info.project.name}.png`,fullPage:true});
});

test("identidade visual permanece disponível quando a API falha", async ({
  page,
}) => {
  await page.route("**/api/analytics", (route) =>
    route.fulfill({ status: 503, json: { detail: "Fonte indisponível" } }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Desempenho da Frota Fantasma" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator(".banner-ghost")
        .evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect(page.getByRole("alert")).toContainText("Fonte indisponível");
});

test("login, logout e sessão expirada", async ({ page }) => {
  let authenticated = false;
  await page.route("**/api/auth/me", (route) =>
    authenticated
      ? route.fulfill({ json: { username: "lider", roles: ["ADMIN"] } })
      : route.fulfill({ status: 401, json: { detail: "Entre na sua conta" } }),
  );
  await page.route("**/api/auth/login", (route) => {
    authenticated = true;
    expect(route.request().headers()["x-csrf-token"]).toBe("test-csrf");
    return route.fulfill({ json: { authenticated: true } });
  });
  await page.route("**/api/auth/logout", (route) => {
    authenticated = false;
    return route.fulfill({ json: { loggedOut: true } });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Acesso ao painel" }),
  ).toBeVisible();
  await page.getByLabel("Usuário", { exact: true }).fill("lider");
  await page.getByLabel("Senha", { exact: true }).fill("senha-de-teste");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(
    page.getByRole("heading", { name: "Desempenho da Frota Fantasma" }),
  ).toBeVisible();
  authenticated = false;
  await page.route("**/api/operations", (route) =>
    route.fulfill({ status: 401, json: { detail: "Sessão expirada" } }),
  );
  await page.goto("/operacoes");
  await expect(
    page.getByRole("heading", { name: "Acesso ao painel" }),
  ).toBeVisible();
  await page.unroute("**/api/operations");
  await page.getByLabel("Usuário", { exact: true }).fill("lider");
  await page.getByLabel("Senha", { exact: true }).fill("senha-de-teste");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(
    page.getByRole("heading", { name: "Coleta de dados" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Acesso ao painel" }),
  ).toBeVisible();
});

test("conta de consulta acessa histórico e não altera regras", async ({
  page,
}) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({ json: { username: "consulta", roles: ["VIEWER"] } }),
  );
  await page.goto("/regras");
  await expect(
    page.getByRole("heading", { name: "Regras de avaliação" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Salvar nova versão" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Atualizar dados" }),
  ).toBeDisabled();
  await page.goto("/recomendacoes?tipo=avaliacoes");
  await expect(
    page.getByRole("button", { name: "Registrar avaliação" }),
  ).toBeDisabled();
});

test("operações mostram falhas e falta de primeira captura sem falso sucesso", async ({
  page,
}) => {
  await page.goto("/operacoes");
  await expect(
    page.getByRole("heading", { name: "Aguardando primeira coleta" }),
  ).toBeVisible();
  await expect(page.getByText("2 falhas nas últimas 24 horas.")).toBeVisible();
  await expect(
    page.getByText("UPSTREAM_UNAVAILABLE", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Conclusão" }),
  ).toBeVisible();
});

test("explicação abre em janela sem esticar a tabela e preserva os dados técnicos", async ({
  page,
}, info) => {
  await page.goto("/membros");
  const table = page.locator(".table-scroll");
  const trigger = page
    .locator(".metric")
    .filter({ hasText: "Média das últimas 4 guerras" })
    .first()
    .getByRole("button");
  await expect(trigger).toBeVisible();
  const before = await table.boundingBox();
  await trigger.click();
  const dialog = page.getByRole("dialog", {
    name: "Média das últimas 4 guerras",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText("Calculado com os registros disponíveis", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText("DERIVED", { exact: true })).not.toBeVisible();
  const after = await table.boundingBox();
  expect(after?.width).toBeCloseTo(before!.width, 0);
  expect(after?.height).toBeCloseTo(before!.height, 0);
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  await page.screenshot({
    path: "test-results/evidence-" + info.project.name + ".png",
  });
  await dialog.locator("summary").click();
  await expect(dialog.getByText("DERIVED", { exact: true })).toBeVisible();
  await expect(
    dialog.getByText("war:1:fame=3200", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("evidências da guerra abrem sem esticar o ranking", async ({ page }) => {
  await page.goto("/guerras/1");
  const trigger = page.getByRole("button", { name: "Evidências", exact: true }).first();
  const row = page.locator(".war-player-table > table > tbody > tr").first();
  await expect(row).toBeVisible();
  await expect(row).toContainText("4/4 guerras com pontos");
  await trigger.click({ trial: true });
  const before = await row.boundingBox();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: /Evidências de/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Pontuação na guerra", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Não informado neste registro").first()).toBeVisible();
  await expect(dialog.getByText("DIRECT_API", { exact: true })).not.toBeVisible();
  expect((await row.boundingBox())?.height).toBe(before?.height);
  const bounds = await dialog.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await dialog.getByText("Consultar registro técnico original").click();
  await expect(dialog.getByText("DIRECT_API", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("candidaturas mantêm membros acessíveis e simulam referência sem alterar regras", async ({ page }) => {
  await page.goto("/anciao");
  const section = page.getByRole("region", { name: "Candidatos a Ancião" });
  const rows = section.locator(".prospect-card");
  await expect(rows).toHaveCount(players.filter(p => p.currentMember && p.role === "member").length);
  await section.getByText("Mais filtros", {exact:true}).click();
  await expect(section.getByLabel("Objetivo de referência (pontos)")).toHaveAttribute("placeholder", "2400");
  await section.getByLabel("Objetivo de referência (pontos)").fill("99999");
  await expect(rows.first()).toContainText("99.999 pontos");
  await section.getByLabel("Objetivo de referência (pontos)").fill("0");
  await expect(section.getByRole("alert")).toBeVisible();
  await section.getByRole("button", {name:"Limpar filtros"}).click();
  await expect(section.getByRole("alert")).toHaveCount(0);
  await expect(rows).toHaveCount(players.length);
});

test("corrida atual ordena pontos do maior ao menor", async ({ page }) => {
  await page.route("**/api/clan/members", route => route.fulfill({ json: ["#A", "#B", "#C", "#D", "#E"].map(tag => ({ tag })) }));
  await page.route("**/api/wars/current", route => route.fulfill({ json: {
    snapshot: { capturedAt: report.generatedAt, state: "warDay", periodType: "warDay" },
    race: { clan: { name: "Frota", participants: [
      { tag: "#A", name: "Zero", fame: 0, decksUsed: 0, decksUsedToday: 0 },
      { tag: "#B", name: "Líder", fame: 2400, decksUsed: 12, decksUsedToday: 4 },
      { tag: "#C", name: "Desconhecido", fame: null, decksUsed: null, decksUsedToday: null },
      { tag: "#D", name: "Empatado", fame: 2400, decksUsed: 12, decksUsedToday: 4 },
      { tag: "#E", name: "Intermediário", fame: 1600, decksUsed: 8, decksUsedToday: 4 },
    ] } },
  } }));
  await page.goto("/guerras");
  const rows = page.locator(".war-player-table > table > tbody > tr");
  await expect(rows).toHaveCount(5);
  await expect(rows.locator("td:nth-child(2)")).toHaveText(["2.400", "2.400", "1.600", "0", "Dados insuficientes"]);
  await expect(rows.locator("td:first-child a")).toHaveText(["Líder", "Empatado", "Intermediário", "Zero", "Desconhecido"]);
  await page.route("**/api/clan/members", route => route.fulfill({ json: [{ tag: "#B" }] }));
  await page.reload();
  await page.getByLabel("Vínculo",{exact:true}).selectOption("current");
  await expect(rows).toHaveCount(1);
  await page.getByLabel("Vínculo",{exact:true}).selectOption("");
  await expect(rows).toHaveCount(5);
  await expect(rows.filter({ hasText: "Zero" })).toContainText("Ex-membro");
});


test("mural mostra fechamento automático e títulos publicados", async ({ page }) => {
  await page.goto("/premiacoes");
  await expect(page.getByText(/Fechamento automático: Segunda-feira às 06h/)).toBeVisible();
  await expect(page.getByText(/Premiações publicadas para o fechamento/)).toBeVisible();
  const final = page.getByRole("heading", { name: "Histórico de premiações" });
  const projection = page.getByRole("heading", { name: "Premiações do clã" });
  await expect(final).toBeVisible();
  expect((await projection.boundingBox())!.y).toBeLessThan((await final.boundingBox())!.y);
  await expect(page.getByRole("link", { name: "Consultar disputa →" })).toBeVisible();
});


test("líder registra contexto e encerra acompanhamento preservando histórico", async ({ page }) => {
  let saved: Record<string, unknown> | null = null;
  await page.route("**/api/leadership/**", async route => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (path.endsWith("/weekly-review/decisions")) return route.fulfill({ json: [] });
    if (path.endsWith("/weekly-review")) return route.fallback();
    if (path.endsWith("/resolve")) {
      saved = { ...saved, status: "RESOLVED", followUpDue: false, resolvedAt: report.generatedAt, resolvedBy: "lider", resolution: route.request().postDataJSON().reason };
      return route.fulfill({ json: saved });
    }
    if (path.endsWith("/notes") && route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.requestKey).toBeTruthy();
      saved = { ...body, id:"note-1",playerTag:players[0].tag,createdAt:report.generatedAt,createdBy:"lider",status:"ACTIVE",followUpDue:true,resolvedAt:null };
      return route.fulfill({ json: saved });
    }
    if (path.endsWith("/active")) return route.fulfill({json:{generatedAt:report.generatedAt,timezone:"America/Sao_Paulo",notes:saved?.status==="ACTIVE"?[saved]:[]}});
    return route.fulfill({json:{items:saved?[saved]:[],totalElements:saved?1:0,page:0,size:20}});
  });
  await page.goto("/membros/" + encodeURIComponent(players[0].tag) + "?tab=notas");
  await page.getByLabel("Tipo de anotação").selectOption("JUSTIFICATION");
  await page.getByLabel("Descrição da anotação").fill("Avisou viagem; conversar no retorno.");
  await page.getByRole("button",{name:"Salvar anotação"}).click();
  await expect(page.getByText("Anotação registrada.")).toBeVisible();
  await expect(page.getByText("Avisou viagem; conversar no retorno.")).toBeVisible();
  await page.goto("/");
  await page.getByText("Investigar prioridades e acompanhamentos", { exact: true }).click();
  const section=page.getByRole("region",{name:"Prioridades do líder"});
  await section.getByLabel("Filtrar prioridade").selectOption("Retomar acompanhamento");
  await expect(section.getByText("1 membros nesta seleção",{exact:false})).toBeVisible();
  await section.getByRole("link",{name:"Abrir histórico e notas →"}).click();
  await page.getByText("Encerrar acompanhamento",{exact:true}).click();
  await page.getByLabel("Resultado do acompanhamento").fill("Retornou e participou da guerra.");
  await page.getByRole("button",{name:"Salvar encerramento"}).click();
  await expect(page.getByText(/Encerrada por lider/)).toBeVisible();
  await expect(page.getByText("Avisou viagem; conversar no retorno.")).toBeVisible();
});

test("consulta não exibe notas nem prioridades privadas", async ({ page }) => {
  await page.route("**/api/auth/me",route=>route.fulfill({json:{username:"consulta",roles:["VIEWER"]}}));
  let privateRequests=0;
  page.on("request",r=>{if(r.url().includes("/api/leadership/")) privateRequests++;});
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Desempenho da Frota Fantasma"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Prioridades do líder"})).toHaveCount(0);
  await page.goto("/membros/"+encodeURIComponent(players[0].tag)+"?tab=notas");
  await expect(page.getByRole("heading",{name:players[0].name,exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Notas da liderança"})).toHaveCount(0);
  expect(privateRequests).toBe(0);
});

test("prioridades permitem percorrer toda a lista e reiniciam página ao buscar", async ({ page }) => {
  const roster = Array.from({length: 12}, (_,i) => ({...players[0], tag:`#TEST${i}`, name:`Tripulante ${i}`, currentMember:true,
    operationalStatus:{...players[0].operationalStatus,value:"OBSERVAR"}}));
  await page.route("**/api/analytics", route=>route.fulfill({json:{...report,players:roster}}));
  await page.goto("/");
  await page.getByText("Investigar prioridades e acompanhamentos", { exact: true }).click();
  const region=page.getByRole("region",{name:"Prioridades do líder"});
  await expect(region.locator(".priority-list > li")).toHaveCount(10);
  await region.getByRole("button",{name:"Próximas prioridades"}).click();
  await expect(region.locator(".priority-list > li")).toHaveCount(2);
  await region.getByLabel("Buscar nas prioridades").fill("Tripulante 11");
  await expect(region.locator(".priority-list > li")).toHaveCount(1);
  await expect(region.getByText("Tripulante 11",{exact:true})).toBeVisible();
});


test("candidaturas mostram cores filtros amostra e acompanhamento manual", async ({ page }) => {
  const roster=structuredClone(players.slice(0,4));
  for(const p of roster) {
    p.metrics.standardDeckTargetPercent=metric(100);p.metrics.recentAlerts=metric(0);
    p.operationalStatus=metric("MANTER");p.elderCandidate=metric(true);
    p.metrics.weeklyDonations=metric(200);p.metrics.observedTenureDays=metric(60);
  }
  roster[0].metrics.recentAverage=metric(2500);
  roster[1].metrics.recentAverage=metric(2320);
  roster[2].metrics.recentAverage=metric(3100,{warsConsidered:1,insufficientSample:true});
  roster[3].metrics.recentAverage=metric(1800);
  await page.route("**/api/analytics",route=>route.fulfill({json:{...report,players:roster}}));
  let note: Record<string,unknown>|null=null;
  await page.route("**/api/leadership/**",async route=>{
    if(route.request().method()==="POST") {
      const body=route.request().postDataJSON();expect(body.kind).toBe("CANDIDACY");expect(body.followUpOn).toBe("2026-12-01");
      note={...body,id:"watch-1",playerTag:roster[1].tag,createdAt:report.generatedAt,createdBy:"lider",status:"ACTIVE",followUpDue:false,resolvedAt:null};
      return route.fulfill({json:note});
    }
    return route.fulfill({json:{generatedAt:report.generatedAt,timezone:"America/Sao_Paulo",notes:note?[note]:[]}});
  });
  await page.goto("/anciao");
  const section=page.getByRole("region",{name:"Candidatos a Ancião"});
  const rows=section.locator(".prospect-card");
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText(roster[0].name);
  await expect(rows.last()).toContainText(roster[2].name);
  await section.getByText("Mais filtros",{exact:true}).click();
  await section.getByLabel("Objetivo de referência (pontos)").fill("2400");
  await section.getByLabel("Filtrar sinal de candidatura").selectOption("strong");
  await expect(rows).toHaveCount(1);await expect(rows.first().locator(".prospect-strong")).toBeVisible();
  await section.getByLabel("Filtrar sinal de candidatura").selectOption("near");
  await expect(rows).toHaveCount(1);await expect(rows.first().locator(".prospect-near")).toBeVisible();
  await expect(rows.first()).toContainText("2.320 / 2.400 pontos");
  await expect(rows.first().locator(".prospect-war-list li")).toHaveCount(4);
  await rows.first().locator(":scope > summary").click();
  await section.getByText("Acompanhar para Ancião",{exact:true}).click();
  await section.getByLabel("Motivo do acompanhamento").fill("Boa participação; acompanhar evolução.");
  await section.getByLabel("Data para reavaliar").fill("2026-12-01");
  await section.getByRole("button",{name:"Salvar acompanhamento"}).click();
  await expect(section.getByText("Candidatura em acompanhamento",{exact:true})).toBeVisible();
  await section.getByLabel("Filtrar sinal de candidatura").selectOption("");
  await section.getByLabel("Somente acompanhados para Ancião").check();
  await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText(roster[1].name);
});

test("alertas não são candidatos próximos e a pendência específica orienta investigação", async ({page}, info) => {
  const roster = structuredClone(players.slice(0,3));
  for (const p of roster) {
    p.metrics.recentAverage = metric(3000);
    p.metrics.standardDeckTargetPercent = metric(100);
    p.metrics.recentAlerts = metric(0);
    p.elderCandidate = metric(true);
    p.operationalStatus = metric("MANTER");
  }
  roster[1].metrics.recentAlerts = metric(1);
  roster[2].metrics.weeklyDonations = metric(20);
  roster[2].elderCandidate = metric(false);
  await page.route("**/api/analytics", route => route.fulfill({json:{...report,players:roster}}));
  await page.goto("/anciao");
  const section = page.getByRole("region", {name:"Candidatos a Ancião"});
  const cards = section.locator(".prospect-card");
  await expect(cards.first()).toContainText(roster[0].name);
  await expect(cards.last()).toContainText("Revisar alertas");
  await section.getByText("Mais filtros", {exact:true}).click();
  await section.getByLabel("Filtrar pendência").selectOption("donations");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(roster[2].name);
  await section.getByRole("button", {name:"Limpar filtros"}).click();
  await section.getByRole("button", {name:/Revisar alertas/}).click();
  await expect(cards).toHaveCount(1);
  await cards.first().locator(":scope > summary").click();
  await cards.first().getByText("Ver guerras, evolução e evidências completas").click();
  await expect(cards.first().locator(".prospect-war-list li")).toHaveCount(4);
  await page.screenshot({path:`test-results/elder-candidates-${info.project.name}.png`,fullPage:true});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await cards.first().getByRole("link", {name:"Comparar membro →"}).click();
  await expect(page.getByRole("button", {name:roster[1].name + " ×"})).toBeVisible();
});

test("candidatos numerados mostram todos os membros e abrem dois níveis de detalhes", async ({page}) => {
  const roster = Array.from({length:43}, (_,i) => {
    const p = structuredClone(players[0]);
    p.tag = `#R${String(i).padStart(2,"0")}`;
    p.name = `Candidato ${i + 1}`;
    p.metrics.recentAverage = metric(3000-i*10);
    p.metrics.standardDeckTargetPercent = metric(100);
    p.metrics.recentAlerts = metric(0);
    return p;
  });
  await page.route("**/api/analytics", route => route.fulfill({json:{...report,players:roster}}));
  await page.goto("/anciao");
  const section=page.getByRole("region",{name:"Candidatos a Ancião"});
  const cards=section.locator(".prospect-card");
  await expect(cards).toHaveCount(43);
  await expect(cards.first().locator(".prospect-position")).toHaveText("1º");
  await expect(cards.last().locator(".prospect-position")).toHaveText("43º");
  await expect(section.getByRole("button", {name:"Próximos candidatos"})).toHaveCount(0);
  await expect(cards.first()).not.toHaveAttribute("open", "");
  await expect(cards.first().locator(".prospect-checklist")).toBeHidden();
  await cards.first().locator(":scope > summary").focus();
  await page.keyboard.press("Enter");
  await expect(cards.first().locator(".prospect-checklist")).toBeVisible();
  await expect(cards.first().locator(".prospect-war-list")).toBeHidden();
  await cards.first().getByText("Ver guerras, evolução e evidências completas",{exact:true}).click();
  await expect(cards.first().locator(".prospect-war-list")).toBeVisible();
  await cards.first().locator(":scope > summary").click();
  await expect(cards.first().locator(".prospect-checklist")).toBeHidden();
  await section.getByLabel("Buscar candidato").fill("Candidato 43");
  await expect(cards).toHaveCount(1);
  await expect(cards.first().locator(".prospect-position")).toHaveText("43º");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("histórico de doações sobrevive ao reset e mantém semana no perfil", async ({ page }) => {
  const previous = "2026-10-05";
  const roster = (values: (number | null)[]) => players.slice(0, 2).map((p, i) => ({
    ...p, metrics: { ...p.metrics, weeklyDonations: metric(values[i], { incompletePeriod: true, insufficientSample: values[i] === null }) },
  }));
  await page.route("**/api/analytics*", route => {
    const week = new URL(route.request().url()).searchParams.get("week") || report.week;
    return route.fulfill({ json: { ...report, week, players: roster(week === previous ? [1200, null] : [0, 40]) } });
  });
  await page.route("**/api/analytics/players/*", route => {
    expect(new URL(route.request().url()).searchParams.get("week")).toBe(previous);
    return route.fulfill({ json: roster([1200, null])[0] });
  });
  await page.goto("/membros");
  await page.getByRole("button", { name: "Semana passada", exact: true }).click();
  await expect(page).toHaveURL(/week=2026-10-05/);
  await expect(page.getByRole("columnheader", { name: "Doações · 05/10/2026" })).toBeVisible();
  await expect(page.locator("tbody").getByText("1.200", {exact:true})).toBeVisible();
  await page.getByRole("link", {name:/Maré Negra/}).click();
  await expect(page).toHaveURL(/week=2026-10-05/);
  await expect(page.getByText(/Consulta histórica · semana de 05/)).toBeVisible();
  await page.getByRole("link", {name:"← Membros"}).click();
  await page.getByRole("button", { name: "Semana atual", exact: true }).click();
  await page.getByLabel("Comparar doações entre semanas").check();
  const comparison = page.getByRole("region", {name:"Comparação de doações"});
  await expect(comparison.locator("tbody tr").first()).toContainText("-1.200");
  await expect(comparison.locator("tbody tr").nth(1)).toContainText("Sem dados para comparar");
  await page.getByLabel("Data da semana", {exact:true}).fill("2026-10-08");
  await expect(page).toHaveURL(/week=2026-10-05/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});


test("recomendações centraliza análises e preserva filtro, histórico e atalhos", async ({ page }) => {
  await page.goto("/recomendacoes");
  const filter = page.getByLabel("Tipo de análise");
  const candidates = page.getByRole("region", { name: "Candidatos a Ancião" });
  await expect(filter).toHaveValue("candidatos");
  await expect(candidates).toBeVisible();
  await expect(page.locator("nav").getByRole("link", { name: "Candidatos a Ancião" })).toHaveCount(0);
  await expect(page.locator("nav").getByRole("link", { name: "Recomendações", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Registrar avaliação" })).toHaveCount(0);
  await filter.selectOption("acompanhamento");
  await expect(candidates).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Membros para acompanhar" })).toBeVisible();
  await page.reload();
  await expect(filter).toHaveValue("acompanhamento");
  await filter.selectOption("avaliacoes");
  await expect(page.getByRole("heading", { name: "Avaliações anteriores" })).toBeVisible();
  await page.getByRole("link", { name: /^Semana de/ }).click();
  await expect(page.getByRole("heading", { name: "Detalhes da avaliação" })).toBeVisible();
  await page.getByRole("link", { name: "← Avaliações" }).click();
  await expect(filter).toHaveValue("avaliacoes");
  await page.goto("/anciao");
  await expect(page).toHaveURL(/\/recomendacoes\?tipo=candidatos$/);
  await expect(candidates).toBeVisible();
  await page.goto("/recomendacoes?tipo=invalido");
  await expect(filter).toHaveValue("candidatos");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Guardião identifica pico e semana encerrada sem relabelar evidências antigas", async ({ page }) => {
  let closing = true;
  await page.route("**/api/recommendations/awards/" + report.week, r => r.fulfill({status: 404}));
  await page.route(/\/api\/analytics(?:\?.*)?$/, async route => {
    const data = structuredClone(report);
    if (closing) {
      data.highlights[1].result = metric(800, {
        period: {
          from: "2026-10-05T03:00:00Z",
          to: "2026-10-12T03:00:00Z",
          basis: "WEEKLY_PEAK_COUNTER_America/Sao_Paulo",
        },
        dataUsed: ["membership:425@2026-10-11T23:12:00Z;source=DIRECT_API:donations=800"],
        incompletePeriod: true,
      });
    }
    await route.fulfill({ json: data });
  });
  await page.goto("/");
  const guardian = page.locator(".royale-award").filter({ has: page.getByRole("heading", { name: "Guardião da Frota" }) });
  await expect(guardian).toContainText("Maior contador semanal coletado");
  await expect(guardian).toContainText("semana encerrada de 05/10/2026");
  await expect(guardian).toContainText("800");
  await guardian.getByRole("link", { name: "Consultar disputa de Guardião da Frota" }).click();
  const capture = page.getByRole("table").locator("time");
  await expect(capture).toHaveAttribute("datetime", "2026-10-11T23:12:00Z");
  await expect(capture).toContainText("20:12:00");
  await page.goBack();
  closing = false;
  await page.reload();
  await expect(guardian).toContainText("Doações observadas");
  await expect(guardian).not.toContainText("semana encerrada");
});

test("prioridades refinadas mostram prazo e levam ao comparativo sem nova decisão", async ({ page }) => {
  await page.route("**/api/leadership/notes/active", route => route.fulfill({json:{
    generatedAt:report.generatedAt,timezone:"America/Sao_Paulo",
    notes:[{id:"follow-1",playerTag:players[0].tag,kind:"AGREEMENT",body:"Conversar sobre participação",
      createdAt:report.generatedAt,createdBy:"lider",status:"ACTIVE",followUpOn:"2026-10-12",
      followUpDue:true,expiresOn:null,resolvedAt:null,resolvedBy:null,resolution:null}]
  }}));
  await page.goto("/");
  await page.getByText("Investigar prioridades e acompanhamentos", { exact: true }).click();
  const priorities=page.getByRole("region",{name:"Prioridades do líder"});
  await priorities.getByLabel("Buscar nas prioridades").fill(players[0].tag);
  await expect(priorities.getByText("Retomar em 12/10/2026 · Há prazo atingido")).toBeVisible();
  await expect(priorities.getByRole("link",{name:"Ver quatro guerras"})).toHaveAttribute("href","/comparativo?q="+encodeURIComponent(players[0].tag));
  await priorities.getByRole("button",{name:"Limpar filtros das prioridades"}).click();
  await expect(priorities.getByLabel("Buscar nas prioridades")).toHaveValue("");
  await expect(priorities.getByLabel("Filtrar prioridade")).toHaveValue("");
});

for (const [name, route] of Object.entries({overview:"/",members:"/membros",profile:"/membros/%23P01",wars:"/guerras/1",comparison:"/comparativo",compare:"/comparar?tags=%23P01,%23P03",recommendations:"/recomendacoes",evaluation:"/recomendacoes/eval-1",awards:"/premiacoes",review:"/expulsoes",rules:"/regras",operations:"/operacoes",donations:"/doacoes"})) {
 test(`auditoria visual ${name}`, async ({page}, info) => {
  if (name === "review") {
    await page.route("**/api/leadership/weekly-review", r => r.fulfill({json:weeklyReviewReport}));
    await page.route("**/api/leadership/weekly-review/decisions?*", r => r.fulfill({json:[]}));
  }
  if (name === "comparison") {
    await page.route("**/api/clan/members", r => r.fulfill({json:players.map(p => ({tag:p.tag,name:p.name}))}));
    await page.route("**/api/wars?*", r => r.fulfill({json:{items:players[0].wars.map(w => ({...w,id:w.warId,source:"DIRECT_API"})),totalElements:players[0].wars.length}}));
  }
  await page.goto(route);
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Carregando registros…");
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  if (name === "comparison") await expect(page.locator(".comparison-table tbody tr").first()).toBeVisible();
  if (name === "review") await expect(page.locator(".review-table tbody tr").first()).toBeVisible();
  if (name === "evaluation") await expect(page.getByRole("heading", {name:"Membros na avaliação"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:`test-results/audit-${name}-${info.project.name}.png`,fullPage:true});
 });
}

// Opt-in publication assets: API fixtures only; never reads the local .env or live data.
test.describe("galeria README", () => {
  test.use({
    viewport: { width: 1440, height: 1100 },
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    reducedMotion: "reduce",
  });
  test("capturas públicas com dados demonstrativos", async ({ page }, info) => {
    test.skip(process.env.UPDATE_README_SCREENSHOTS !== "1" || info.project.name !== "desktop",
      "Geração explícita de imagens públicas, somente desktop.");
    await page.clock.setFixedTime(new Date(report.generatedAt));
    const demo = structuredClone(report);
    demo.ruleVersion = "analytics-v3";
    const winner = demo.players[3];
    winner.wars[0].decksUsed = metric(16);
    demo.players.forEach((p, i) => {
      const recent = p.wars.slice(0, 4);
      const points = recent.map(w => Number(w.points.value));
      p.metrics.recentAverage = metric(points.reduce((a,b) => a+b,0)/4, {
        dataUsed: recent.map(w => `war:${w.warId};source=DIRECT_API`),
        reason: "Soma dos pontos conhecidos dividida pelas quatro guerras analisadas. Zeros explícitos entram na média; registros ausentes permanecem desconhecidos.",
      });
      p.metrics.recentPoints = metric(points.reduce((a,b) => a+b,0));
      const decks = recent.reduce((total, w) => total + Number(w.decksUsed.value), 0);
      p.metrics.recentDecks = metric(decks);
      p.metrics.standardDeckTargetPercent = metric(decks / 64 * 100);
      p.metrics.recentAlerts = metric(i < 2 ? 0 : 1);
    });
    demo.evolution = Array.from({length:8}, (_, i) => {
      const week = new Date(`${demo.week}T00:00:00Z`);
      week.setUTCDate(week.getUTCDate() - (7-i)*7);
      return {week:week.toISOString().slice(0,10), metrics:{
        averagePoints:metric([2120,2280,2190,2430,2360,2510,2580,2650][i]),
        participationPercent:metric([75,80,85,80,90,95,90,100][i]),
        observedDonations:metric([720,810,760,880,920,850,980,900][i], {incompletePeriod:true}),
      }};
    });
    demo.clan.currentMembers = metric(5);
    demo.clan.averageRecentPoints = metric(2650);
    demo.clan.participationPercent = metric(100);
    demo.clan.observedWeeklyDonations = metric(900, {incompletePeriod:true});
    demo.clan.membersToObserve = metric(2);
    demo.clan.membersToReview = metric(1);
    demo.clan.membersOffline = metric(0);
    demo.highlights[2].result = demo.players[2].metrics.recentAverage;
    // A classificação e a trajetória usam o mesmo fechamento demonstrativo.
    const cutoff = Date.parse(demo.week + "T03:00:00Z");
    const start = cutoff - 7 * 86_400_000;
    const capturedAt = new Date(cutoff - 1_800_000).toISOString();
    const points = [
      [0, 10500], [1, 10580], [2, 10750], [3, 10690], [4, 10860],
      [5, 11045], [6, 11320], [7, 11200],
    ].flatMap(([day, trophies], i, days) => {
      const next = days[i + 1];
      if (!next) return [];
      return Array.from({ length: 48 }, (_, halfHour) => {
        const at = new Date(start + (48 * day + halfHour) * 1_800_000);
        const fraction = halfHour / 47;
        const value = trophies + fraction * (next[1] - trophies)
          + 19 * Math.sin(fraction * Math.PI * 4) * Math.sin(fraction * Math.PI);
        return { capturedAt: at.toISOString(), trophies: Math.round(value), source: "Elenco" };
      }).filter((_, hour) => (day !== 2 && day !== 4) || hour < 9 || hour > 23);
    });
    const source = "WEEKLY_CLOSING", era = "trophy-road-weekly-v2";
    const members = demo.players.map(({tag, name}) => ({tag, name, active: true}));
    const ranking = [members[3], members[0], members[2], members[1], members[4]].map((m, i) => ({
      ...m, firstTrophies: 10500 - i * 100, lastTrophies: 10500 - i * 100 + [700, 290, 210, 55, -20][i],
    }));
    const candidate = { position: 1, tag: winner.tag, name: winner.name, previousTrophies: 10500,
      trophies: 11200, previousRecord: 11000, record: 11200, improvement: 200, netChange: 700,
      warMedals: 2600, decksUsed: 16, eligible: true, reasons: [], capturedAt };
    const close = { week: demo.week, trophies: candidate.trophies, capturedAt, source, era };
    await page.route("**/api/legendary-awards?*", r => r.fulfill({json: {
      enabled: true, official: false, recordSource: source, recordEra: era, weeks: [demo.week],
      page: 0, totalWeeks: 1, nextCollectionAt: new Date(cutoff + 7 * 86_400_000 + 6 * 3_600_000).toISOString(),
      result: { cycle: {week: demo.week, closesAt: new Date(cutoff).toISOString(), status: "COMPLETE",
        recordSource: source, recordEra: era, official: false, winnerTag: winner.tag},
        candidates: [candidate] },
    }}));
    await page.route("**/api/ladder/timeline?*", r => r.fulfill({json: {
      tag: winner.tag, members, start: new Date(start).toISOString(), end: new Date(cutoff - 1).toISOString(),
      points, closings: [close], clanClimb: {firstAt: points[0].capturedAt, lastAt: capturedAt,
        compared: ranking.length, ranking, leaders: ranking.slice(0, 1)},
    }}));
    demo.highlights[0].result = metric(3200, {reason: "decks=16"});
    demo.highlights[1].result = metric(486, {period: {basis: "WEEKLY_PEAK_COUNTER_UTC",
      from: "2026-10-04T21:00:00Z", to: "2026-10-11T21:00:00Z"}});
    await page.route("**/api/recommendations/awards/" + demo.week, r => r.fulfill({json: {
      awards: demo.highlights.map(evidence => ({title: evidence.title, evidence})),
    }}));
    const observedDecks = [[4,3,0,4,null], [4,1,2,4,3], [4,4,null,4,0], [4,2,0,4,4]];
    await page.route("**/api/wars/season", r => r.fulfill({json: {
      start: new Date(start).toISOString().slice(0,10), latestPeriod: 6,
      days: observedDecks.map((decks, i) => {
        const at = new Date(start + (3 + i) * 86_400_000 + (19 * 60 + 20) * 60_000).toISOString();
        return {period: 3+i, type: "warDay", capturedAt: at, rosterAt: at,
          members: members.map((p, j) => ({...p, decks: decks[j]}))};
      }),
    }}));
    await page.route("**/api/analytics", r => r.fulfill({json:demo}));
    await page.route("**/api/analytics/players/*", r => r.fulfill({json:demo.players.find(p => decodeURIComponent(new URL(r.request().url()).pathname).endsWith(p.tag))}));
    await page.route(/\/api\/wars\/\d+$/, r => {
      const id = Number(new URL(r.request().url()).pathname.split("/").at(-1));
      const war = players[0].wars.find(w => w.warId === id)!;
      return r.fulfill({json:{
        war: {...war,id,source:"DIRECT_API",capturedAt:report.generatedAt},
        participants:demo.players.map(p => ({playerTag:p.tag,name:p.name,
          contribution:p.wars.find(w => w.warId === id)?.points.value,
          decksUsed:p.wars.find(w => w.warId === id)?.decksUsed.value,source:"DIRECT_API"})),
      }});
    });
    await page.route("**/api/clan/members", r => r.fulfill({json:players.map(p => ({tag:p.tag,name:p.name}))}));
    await page.route("**/api/wars?*", r => r.fulfill({json:{items:players[0].wars.map(w => ({...w,id:w.warId,source:"DIRECT_API"})),totalElements:players[0].wars.length}}));
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    const capture = async (name: string) => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map(img => {
          img.loading = "eager";
          return img.decode().catch(() => {});
        }));
      });
      await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (name !== "ladder") await page.mouse.move(0, 0);
      const bounds: Record<string, [string, string]> = {
        awards: [".awards-four", ".awards-four"],
        ladder: [".ladder-controls", ".ladder-plot-panel"],
        "war-season": [".season-console", ".season-matrix"],
      };
      let clip;
      if (bounds[name]) {
        const [first, last] = bounds[name];
        const a = await page.locator(first).boundingBox(), b = await page.locator(last).boundingBox();
        if (!a || !b) throw new Error("Área da captura ausente: " + name);
        const offset = await page.evaluate(() => scrollY);
        clip = {x: a.x, y: a.y + offset, width: a.width, height: b.y + b.height - a.y};
      }
      await page.screenshot({path:`../docs/screenshots/readme/${name}.png`,animations:"disabled",fullPage:!!clip,clip});
    };
    for (const [name, route] of [
      ["overview", "/"], ["war-comparison", "/comparativo"], ["candidates", "/recomendacoes"],
      ["player-profile", "/membros/%23P01"], ["awards", "/premiacoes"],
      ["ladder", "/premiacoes/fantasma-lendario"], ["war-season", "/guerra-da-temporada"],
    ]) {
      if (process.env.README_SCREENSHOT_NAMES && !process.env.README_SCREENSHOT_NAMES.split(",").includes(name)) continue;
      await page.setViewportSize({width: name === "awards" ? 1800 : 1440, height: 1100});
      await page.goto(route);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator("main")).not.toContainText("Carregando registros…");
      if (name === "awards") {
        await expect(page.locator(".awards-four")).toContainText("11.200");
        await expect(page.locator(".awards-four")).toContainText("486 doações");
      }
      if (name === "ladder") {
        await page.getByRole("link", {name: "Ver trajetória"}).first().click();
        await expect(page.locator(".ladder-page")).toContainText("O losango dourado marca");
        await page.locator(".ladder-chart circle").nth(points.findIndex(p => p.trophies === 11320)).hover();
        await expect(page.locator(".ladder-tooltip")).toContainText("11.320 troféus");
      }
      if (name === "war-season") {
        await page.locator(".season-matrix summary").click();
        await page.locator(".season-matrix").getByRole("checkbox").check();
        await expect(page.locator(".season-matrix tbody tr")).toHaveCount(3);
      }
      if (name === "war-comparison") await expect(page.locator(".comparison-table tbody tr").first()).toBeVisible();
      if (name === "candidates") await expect(page.locator(".prospect-card").first()).toBeVisible();
      if (name === "war-comparison" || name === "candidates") {
        await page.locator(name === "war-comparison" ? ".comparison-facts" : ".elder-prospects")
          .evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 20));
      }
      await capture(name);
    }
    if (process.env.README_SCREENSHOT_NAMES && !process.env.README_SCREENSHOT_NAMES.split(",").includes("metric-evidence")) {
      expect(errors).toEqual([]);
      return;
    }
    await page.setViewportSize({width:1440,height:1100});
    await page.goto("/membros/%23P01");
    await page.getByRole("button", {name:/Média das últimas 4 guerras/}).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await capture("metric-evidence");
    expect(errors).toEqual([]);
  });
});

test("evolução semanal sincroniza as barras e abre a semana escolhida", async ({page, isMobile}) => {
  await page.goto("/");
  const chart = page.locator(".weekly-evolution");
  await expect(chart.getByText(/Semana de .*Em andamento/)).toBeVisible();
  if (isMobile) {
    await chart.getByLabel("Indicador", {exact:true}).selectOption("observedDonations");
    await expect(chart.locator(".evolution-card:visible")).toHaveCount(1);
    await chart.locator(".evolution-card:visible button").nth(6).tap();
  } else {
    const bars = chart.locator(".evolution-card").first().getByRole("button");
    await bars.last().focus();
    await page.keyboard.press("ArrowLeft");
  }
  await expect(chart.getByRole("tooltip")).toContainText("05/10/2026");
  await expect(chart.locator("li:nth-child(7)[data-selected=true]")).toHaveCount(3);
  await chart.getByRole("link", {name:"Doações observadas"}).click();
  await expect(page.getByLabel("Filtrar semana de doações")).toHaveValue("2026-10-05");
});

test("acompanhamento combina motivos e preserva o recorte ao voltar da revisão", async ({page}) => {
  const member = {...players[0], tag: weeklyReviewReport.members[0].tag, operationalStatus: metric("REVISAR"), followUpReasons:["WAR","ACTIVITY"]};
  await page.route("**/api/analytics?week=*", r => r.fulfill({json:{...report,players:[member]}}));
  await page.goto("/recomendacoes?tipo=acompanhamento&week="+report.week);
  await page.getByRole("combobox",{name:"Situação",exact:true}).selectOption("REVISAR");
  await page.getByRole("combobox",{name:"Motivo",exact:true}).selectOption("INSUFFICIENT_DATA");
  await expect(page.locator(".recommendation-row")).toHaveCount(0);
  await page.getByRole("combobox",{name:"Motivo",exact:true}).selectOption("ACTIVITY");
  await expect(page.locator(".recommendation-row")).toHaveCount(1);
  await page.getByRole("combobox",{name:"Motivo",exact:true}).selectOption("WAR");
  await page.getByRole("link",{name:"Ver na revisão semanal"}).click();
  expect(new URL(page.url()).searchParams.get("membro")).toBe(member.tag);
  expect(new URL(page.url()).searchParams.get("week")).toBe(report.week);
  await page.goBack();
  await expect(page.getByRole("combobox",{name:"Motivo",exact:true})).toHaveValue("WAR");
  await expect(page.getByRole("combobox",{name:"Situação",exact:true})).toHaveValue("REVISAR");
});

test("contadores de candidaturas refletem a busca e o tipo de pendência após recarregar",async ({page})=>{
  await page.goto("/recomendacoes");
  const section=page.getByRole("region",{name:"Candidatos a Ancião"});
  await section.getByLabel("Buscar candidato").fill(players[0].tag);
  const total=section.getByRole("button",{name:/Todos os membros/});
  await expect(total.locator("strong")).toHaveText("1");
  await section.getByText("Mais filtros",{exact:true}).click();
  await section.getByLabel("Filtrar pendência").selectOption("tenure");
  await section.getByLabel("Tipo de pendência").selectOption("unknown");
  await expect(total.locator("strong")).toHaveText("0");
  await page.reload();
  await expect(total.locator("strong")).toHaveText("0");
  await expect(section.getByLabel("Buscar candidato")).toHaveValue(players[0].tag);
});

test("cartões da visão geral abrem a lista e o filtro correspondentes", async ({page}) => {
  for (const [link, filter, value] of [
    ["Ver médias por membro", "Ordenar membros", "recentAverage"],
    ["Ver participação por membro", "Ordenar membros", "recentParticipation"],
    ["Ver doações por membro", "Valores do histórico de doações", "observed"],
    ["Ver quem revisar", "Situação", "REVISAR"],
    ["Ver quem observar", "Situação", "OBSERVAR"],
  ]) {
    await page.goto("/");
    await page.getByRole("link", {name: new RegExp(link)}).click();
    await expect(page.getByRole("combobox", {name:filter, exact:true})).toHaveValue(value);
    await expect(page).toHaveURL(new RegExp("week=" + report.week));
  }
});
test("histórico do membro permite explorar pontos e decks por temporada", async ({page}, info) => {
  await page.goto("/membros/%23P01");
  await page.getByRole("button", {name:"Guerras", exact:true}).click();
  const chart = page.locator(".member-war-chart");
  const first = chart.getByRole("button").first();
  if (info.project.name === "desktop") await first.hover();
  else await first.tap();
  await expect(chart.getByRole("tooltip")).toContainText("2.700 pontos");
  await expect(chart.locator("figcaption")).toContainText("2.700 pontos");
  await expect(chart.locator("figcaption")).toContainText("16 decks usados");
  await expect(chart.getByRole("link", {name:"Ver guerra"})).toHaveAttribute("href","/guerras/6");
  await expect(chart.getByText("Temp. 137", {exact:true})).toBeVisible();
});

test("Alma Imortal mostra o pódio da temporada e a parcial de cada semana", async ({page}) => {
  const ranking = ["Ana", "Bia", "Cris", "Dani"].map((name, i) => ({
    tag: "#P"+i, name, complete: 4, decks: 64, average: 2500, donations: 620-i*100, donationWeeks: 4,
  }));
  await page.route("**/api/immortal-season*", route => {
    const params = new URL(route.request().url()).searchParams;
    const past = params.get("section") === "1";
    const calendar = {currentSeason:139, publishedSeasons:[139,138]};
    if (params.get("season") === "138") return route.fulfill({json:{...calendar, sections:[], selected:{
      season:138, section:4, wars:5, published:"2026-11-30T09:40:00Z", status:"FINAL",
      ranking: ranking.map(m => ({...m, average:2810, donations:740, donationWeeks:5})),
    }}});
    return route.fulfill({json: {...calendar, sections: [3,2,1,0], selected: {
      season: 139, section: past ? 1 : 3, wars: past ? 2 : 4, status: past ? "PARTIAL" : "FINAL",
      published: "2026-12-28T09:40:00Z", ranking,
    }}});
  });
  await page.goto("/premiacoes");
  await page.getByRole("link", {name: "Consultar classificação do Alma Imortal"}).click();
  const podium = page.getByRole("table", {name: "Pódio do Alma Imortal"});
  await expect(podium.locator("tbody tr")).toHaveCount(3);
  await expect(podium.locator("tbody tr").nth(1)).toContainText("520");
  await expect(podium.locator("tbody tr").nth(2)).toContainText("2.500");
  await page.getByLabel("Classificação até a semana").selectOption("1");
  await expect(page.getByText("Classificação parcial", {exact: true})).toBeVisible();
  await expect(podium).toHaveCount(0);
  await expect(page.getByRole("table", {name: "Classificação do Alma Imortal"}).locator("tbody tr")).toHaveCount(4);
  await page.getByRole("combobox", {name:"Temporada", exact:true}).selectOption("138");
  await expect(page).toHaveURL(/alma-imortal\?season=138$/);
  await expect(page.getByLabel("Classificação até a semana")).toHaveCount(0);
  await expect(podium.locator("tbody tr")).toHaveCount(3);
  await expect(podium.locator("tbody tr").first()).toContainText("2.810");
  await expect(podium.locator("tbody tr").first()).toContainText("740");
  await page.reload();
  await expect(page.getByRole("combobox", {name:"Temporada", exact:true})).toHaveValue("138");
  await page.getByRole("combobox", {name:"Temporada", exact:true}).selectOption("");
  await expect(page.getByLabel("Classificação até a semana")).toHaveValue("");
  await expect(podium.locator("tbody tr").first()).toContainText("620");
});

test("Dias offline abre o elenco atual em ordem de inatividade e filtra o mínimo de dias", async ({page}) => {
  const sample = structuredClone(report);
  const capture = "2026-10-12T12:00:00Z";
  const hours = [121, null, 137, 54, 200];
  sample.players.forEach((p,i) => {
    const elapsed = hours[i];
    p.currentMember = i !== 4;
    p.metrics.offlineDays = metric(elapsed === null ? null : Math.floor(elapsed / 24),
      {period:{from:capture, to:capture, basis:"MEMBER_SNAPSHOT"}});
    p.metrics.lastKnownActivity = metric(elapsed === null ? null : new Date(Date.parse(capture)-elapsed*3600000).toISOString());
  });
  await page.route("**/api/analytics", r => r.fulfill({json:sample}));
  await page.goto("/membros?week=2026-10-05");
  await page.getByRole("button",{name:"Dias offline",exact:true}).click();
  await expect(page).toHaveURL(/membros\?ordem=offlineDays$/);
  await expect(page.getByLabel("Data da semana")).toHaveCount(0);
  const rows = page.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("5d 17h");
  await expect(rows.last()).toContainText("Sem leitura");
  await page.getByLabel("Mínimo de dias offline").fill("5");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText("5d 1h");
});
