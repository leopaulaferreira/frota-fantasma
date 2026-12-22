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
  const period = page.getByRole("group", {name:"Período"});
  await expect(period.getByRole("button",{name:"Total"})).toHaveAttribute("aria-pressed","true");
  await expect(period.getByRole("button")).toHaveText(["Total","7 dias","14 dias","30 dias"]);
  await period.getByRole("button",{name:"7 dias"}).click();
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
  await page.getByRole("button",{name:"30 dias",exact:true}).click();
  await expect(page.getByText("2 membros empatados")).toBeVisible();
  await expect(page.locator(".clan-ranking")).toHaveAttribute("open","");
  await expect(page.locator(".clan-ranking tbody tr td:first-child")).toHaveText(["1º","1º"]);
  await page.getByRole("button",{name:"Ver trajetória de BBB"}).click();
  await expect(page.getByLabel("Membro",{exact:true})).toHaveValue("#BBB");
  await expect(page.getByRole("button",{name:"30 dias",exact:true})).toHaveAttribute("aria-pressed","true");
});

test("card e ranking compartilham a referência de fechamento", async ({page}) => {
  await page.route("**/api/auth/me", r => r.fulfill({json:{username:"viewer",roles:["VIEWER"]}}));
  await page.route("**/api/ladder/timeline?*", r => {
    const reference = new URL(r.request().url()).searchParams.get("climbReference");
    const starts: Record<string, number> = {CLOSING:13500, WEEK:13000, TWO_WEEKS:12900, THIRTY_DAYS:12700};
    const member = {tag:"#A", name:"Navegante", active:true};
    const row = {...member, firstTrophies:starts[reference ?? ""], lastTrophies:13530, peakTrophies:13600};
    const newcomer = {tag:"#B", name:"Recém-chegado", firstTrophies:null,lastTrophies:8500,peakTrophies:8520};
    const firstAt = reference === "CLOSING" ? "2026-12-14T02:49:00Z" : "2026-12-12T03:00:00Z";
    const lastAt = "2026-12-19T02:14:00Z";
    return r.fulfill({json:{tag:member.tag, members:[member], start:firstAt, end:lastAt,
      points:[], closings:[], clanClimb:{firstAt,lastAt,compared:1,ranking:[row],unranked:[newcomer],leaders:[row]}}});
  });
  await page.goto("/ladder");
  const card = page.locator(".ladder-totals article").last();
  const period = page.getByRole("group", {name:"Período"});
  await expect(period.getByRole("button",{name:"Total"})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"Semana em andamento"}).click();
  await expect(card).toContainText("+30 troféus");
  await expect(page.locator(".clan-ranking")).toHaveAttribute("open","");
  const ranking = page.locator(".clan-ranking");
  await expect(ranking.getByRole("columnheader",{name:"Fechamento"})).toBeVisible();
  await expect(ranking.locator("tbody tr").first().locator("td:nth-child(-n+5)")).toHaveText(["1º","13.500","13.530","+30"]);
  await expect(ranking.getByRole("combobox")).toHaveCount(0);
  await expect(card.getByRole("combobox")).toHaveCount(0);
  await period.getByRole("button",{name:"7 dias"}).click();
  await expect(card).toContainText("+530 troféus");
  await expect(ranking.locator("tbody tr").first().locator("td:nth-child(-n+5)")).toHaveText(["1º","13.000","13.530","+530"]);
  await period.getByRole("button",{name:"14 dias"}).click();
  await expect(ranking.locator("tbody tr").first().locator("td:nth-child(-n+5)")).toHaveText(["1º","12.900","13.530","+630"]);
  await period.getByRole("button",{name:"30 dias"}).click();
  await expect(card).toContainText("+830 troféus");
  await expect(ranking.locator("summary")).toContainText("30 dias · 2 membros");
  await expect(ranking.locator("tbody tr").first()).toContainText("13.600");
  await expect(ranking.locator("tbody tr").last()).toContainText("Sem comparação");
  await expect(ranking.locator("tbody tr").last()).toContainText("8.520");
  await page.reload();
  await expect(period.getByRole("button",{name:"Total"})).toHaveAttribute("aria-pressed","true");
  await expect(card).toContainText("Fantasma Lendário · fechamento");
});

test("ranking distingue meta de guerra, elegibilidade e leitura parcial", async ({page}) => {
  const members = [
    { tag: "#A", name: "Primeiro da Ladder", firstTrophies: 10000, lastTrophies: 10500 },
    { tag: "#B", name: "Vencedor da disputa", firstTrophies: 12520, lastTrophies: 12908 },
    { tag: "#D", name: "Outro elegível", firstTrophies: 9000, lastTrophies: 9150 },
    { tag: "#C", name: "Sem recorde", firstTrophies: 8000, lastTrophies: 8000 },
  ];
  await page.route("**/api/auth/me", r => r.fulfill({json:{username:"viewer",roles:["VIEWER"]}}));
  await page.route("**/api/ladder/timeline?*", r => r.fulfill({json:{
    tag:"#D", members, start:"2026-12-21T03:00:00Z", end:"2026-12-27T18:00:00Z", points:[], closings:[],
    clanClimb:{firstAt:"2026-12-21T03:00:00Z",lastAt:"2026-12-27T18:00:00Z",compared:members.length,leaders:[members[0]],ranking:members},
  }}));
  await page.route("**/api/legendary-awards?page=0", r => r.fulfill({json:{result:{
    cycle:{week:"2026-12-21",status:"COMPLETE",winnerTag:"#B"}, candidates:[
      {tag:"#B",name:"Vencedor da disputa",position:1,trophies:12908,previousRecord:12520,improvement:388,warMedals:1650,decksUsed:16,eligible:true,reasons:[]},
      {tag:"#D",name:"Outro elegível",position:2,trophies:9150,previousRecord:9000,improvement:150,warMedals:1800,decksUsed:16,eligible:true,reasons:[]},
      {tag:"#A",name:"Primeiro da Ladder",position:null,trophies:10000,previousRecord:9990,improvement:10,warMedals:900,decksUsed:4,eligible:false,reasons:["Menos de 1.600 medalhas na guerra"]},
      {tag:"#OLD",name:"Saiu do clã",position:null,trophies:8000,previousRecord:8000,improvement:0,warMedals:2000,decksUsed:16,eligible:false,reasons:["Sem superação positiva do recorde"]},
    ],
  }}}));
  await page.route("**/api/wars/current", r => r.fulfill({json:{
    snapshot:{capturedAt:"2026-12-27T17:59:00Z",periodIndex:13,periodType:"warDay"},
    race:{clan:{participants:[{tag:"#A",fame:1600,decksUsed:16},{tag:"#C",fame:0,decksUsed:0}]}},
  }}));
  await page.goto("/ladder");
  await expect(page.locator(".clan-ranking")).toHaveAttribute("open","");
  const rows = page.locator(".clan-ranking tbody tr");
  await expect(rows.first()).toContainText("Vencedor da disputa");
  await expect(rows.first()).toContainText("+388");
  await expect(rows.first()).toHaveClass(/ladder-eligible/);
  await expect(rows.nth(1)).toHaveAttribute("aria-current","true");
  await expect(rows.nth(1).locator("td").first()).toHaveCSS("background-color", "rgba(140, 235, 213, 0.09)");
  for (const cell of ["th", "td"]) {
    await expect(rows.nth(1).locator(cell).first()).toHaveCSS("border-top-style", "solid");
  }
  const card = page.locator(".ladder-totals article").last();
  const winner = await card.getByText("Vencedor da disputa", { exact: true }).boundingBox();
  const gain = await card.getByRole("link", { name: "+388 troféus ↗" }).boundingBox();
  expect(gain!.y).toBeGreaterThanOrEqual(winner!.y + winner!.height);
  await expect(rows.nth(2)).toContainText("Meta não atingida");
  await expect(rows.nth(2).locator("td").first()).toHaveCSS("background-color", "rgba(226, 73, 86, 0.08)");
  await expect(rows.nth(3)).toContainText("Saiu do clã");
  const filter = page.getByRole("checkbox",{name:"Somente elegíveis ao Fantasma Lendário"});
  await expect(filter).not.toBeChecked();
  await filter.check();
  await expect(rows).toHaveCount(2);
  await expect(rows.locator("td:first-child")).toHaveText(["1º","2º"]);
  await filter.uncheck();
  await expect(rows).toHaveCount(4);
  await filter.check();
  await page.getByRole("button",{name:"Semana em andamento"}).click();
  await expect(filter).toHaveCount(0);
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("Primeiro da Ladder");
  await expect(rows.first()).toContainText("+500");
  await expect(rows.nth(0)).toContainText("Meta de guerra atingida");
  await expect(rows.nth(1)).toContainText("Sem leitura");
  await expect(rows.nth(3)).toContainText("0/16");
  await expect(page.locator(".clan-ranking tr:is(.ladder-eligible, .ladder-missed)")).toHaveCount(0);
});
