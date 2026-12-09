import { test, expect } from "@playwright/test";
for (const empty of [false, true]) test(`Ladder: histórico ${empty ? "ausente" : "com perdas e lacunas"}`, async ({ page, isMobile }) => {
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({ json: path === "/api/auth/me" ? { username: "viewer", roles: ["VIEWER"] }
      : path === "/api/ladder/monitoring" ? { enabled: true, nextScheduledAt: "2026-11-30T09:00:00Z", missingPlayers: [], runs: [] }
      : { start: "2026-11-23T03:00:00Z", end: "2026-11-29T22:00:00Z", tag: "#AAA", members: empty ? [] : [{ tag: "#AAA", name: "Teste", active: true }], closings: [], points: empty ? [] : [
        { tag: "#AAA", date: "2026-11-26", capturedAt: "2026-11-26T09:00:00Z", trophies: 10000, source: "Elenco" },
        { tag: "#AAA", date: "2026-11-27", capturedAt: "2026-11-26T09:30:00Z", trophies: 10500, source: "Elenco" },
        { tag: "#AAA", date: "2026-11-29", capturedAt: "2026-11-29T12:00:00Z", trophies: 10200, source: "Perfil diário" },
      ] } });
  });
  await page.goto("/ladder");
  const analyses = page.locator(".nav-group").filter({has:page.getByText("Análises",{exact:true})});
  await expect(analyses.getByRole("link",{name:"Evolução da Ladder"})).toHaveAttribute("aria-current","page");
  await expect(page.getByRole("heading", { name: "Evolução da Ladder" })).toBeVisible();
  await expect(page.getByLabel("Período", {exact:true})).toHaveValue("7");
  const arena = page.locator(".ladder-arena-stage .heading-art");
  await expect(arena).toHaveAttribute("src", "/assets/royale/legendary-arena.png");
  await expect.poll(() => arena.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  if (!isMobile) {
    const companion = page.locator(".ladder-companion");
    await expect(companion.locator("img")).toHaveAttribute("src","/assets/royale/golden-knight.png");
    await companion.hover({position:{x:10,y:10}});
    await expect.poll(() => companion.evaluate(el => el.style.getPropertyValue("--art-x"))).not.toBe("");
    await page.mouse.move(0,0);
    await expect.poll(() => companion.evaluate(el => el.style.getPropertyValue("--art-x"))).toBe("");
  }
  const monitoring=page.locator(".ladder-monitor");
  await expect(monitoring).not.toHaveAttribute("open","");
  await monitoring.locator("summary").click();
  await expect(monitoring).toContainText("Coleta habilitada");
  await monitoring.locator("summary").click();
  if (empty) {
    await expect(page.getByText(/Sem leituras de troféus deste membro/)).toBeVisible();
    await expect(page.locator("svg[role=img]")).toHaveCount(0);
  } else {
    const variation = page.locator("article").filter({ hasText: "Variação entre leituras" });
    await expect(variation).toContainText(/26.11.2026.*06:00.*29.11.2026.*09:00/);
    await page.getByText("Leituras do período", {exact:true}).click();
    await expect(page.getByText("-300", { exact: true })).toBeVisible();
    await expect(page.getByText("+500", { exact: true })).toBeVisible();
    await expect(page.locator("strong").filter({ hasText: "+200" })).toBeVisible();
    await expect(page.locator("svg[role=img] circle")).toHaveCount(3);
    await expect(page.locator(".ladder-trace")).toHaveCount(2);
    await expect(page.locator(".ladder-dayline")).toHaveCount(7);
    const dot=page.locator(".ladder-chart circle").first();
    if(isMobile) await dot.tap(); else await dot.hover();
    await expect(page.locator(".ladder-tooltip")).toContainText("10.000 troféus");
  }
  await expect(page.getByText("Ainda não há fechamento semanal para este membro no período.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("maior subida abre a trajetória de cada líder e preserva o período", async ({page}) => {
  await page.route("**/api/auth/me", route => route.fulfill({json:{username:"viewer",roles:["VIEWER"]}}));
  await page.route("**/api/ladder/timeline?*", route => {
    const tag = new URL(route.request().url()).searchParams.get("tag") ?? "#AAA";
    const members = ["#AAA","#BBB"].map(tag => ({tag,name:tag.slice(1),active:true}));
    return route.fulfill({json:{tag,members,start:"2026-11-23T03:00:00Z",end:"2026-11-29T22:00:00Z",points:[],closings:[],
      clanClimb:{firstAt:"2026-11-23T04:00:00Z",lastAt:"2026-11-29T21:00:00Z",compared:2,
        ranking:members.map(m=>({...m,firstTrophies:9100,lastTrophies:9420})),
        leaders:members.map(m=>({...m,firstTrophies:9100,lastTrophies:9420}))}}});
  });
  await page.goto("/ladder");
  await page.getByLabel("Período",{exact:true}).selectOption("30");
  await expect(page.getByText("2 membros empatados")).toBeVisible();
  await page.getByText(/Ranking de troféus do período/).click();
  await expect(page.locator(".clan-ranking tbody tr td:first-child")).toHaveText(["1º","1º"]);
  await page.getByRole("button",{name:"Ver trajetória de BBB"}).click();
  await expect(page.getByLabel("Membro",{exact:true})).toHaveValue("#BBB");
  await expect(page.getByLabel("Período",{exact:true})).toHaveValue("30");
});
