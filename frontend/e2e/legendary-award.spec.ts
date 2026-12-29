import { test, expect } from "@playwright/test";
import { award, report } from "./fixtures";
import type { LegendaryOverview, LegendaryCandidate } from "../src/components/LegendaryAward";

const candidate: LegendaryCandidate = {
  position: 1, tag: "#AAA", name: "Membro de teste", previousTrophies: 10500, trophies: 11200,
  netChange: 700, previousRecord: 11000, record: 11200, improvement: 200,
  warMedals: 1600, decksUsed: 16, eligible: true, reasons: [], capturedAt: "2026-12-07T09:01:00Z", apiBestTrophies: 13000,
};
const baseline: LegendaryOverview = {
  enabled: true, official: false, recordSource: "OBSERVED", recordEra: "test-era",
  nextCollectionAt: "2026-12-14T09:00:00Z", weeks: [], page: 0, totalWeeks: 0, result: null,
};
function result(week = "2026-12-07"): LegendaryOverview {
  return { ...baseline, weeks: ["2026-12-07", "2026-11-30"], totalWeeks: 2, result: {
    cycle: { week, closesAt: week + "T09:00:00Z", deadline: week + "T11:00:00Z", finalizedAt: week + "T09:02:00Z",
      status: "COMPLETE", recordSource: "OBSERVED", recordEra: "test-era", official: false, winnerTag: "#AAA" },
    candidates: [candidate, { ...candidate, tag: "#BBB", name: "Sem histórico", previousTrophies: null, previousRecord: null,
      improvement: null, netChange: null, eligible: false, position: null, reasons: ["Sem base válida na semana anterior"] }],
    notice: "Resultado experimental. Não integra os títulos nem as mensagens oficiais do clã.",
  }};
}
test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === "/api/auth/me" ? { username: "viewer", roles: ["VIEWER"] }
      : path === "/api/recommendations/awards/recipients" ? [{tag:"#AAA", name:candidate.name}]
      : path === "/api/analytics" ? report
      : path === "/api/recommendations/automation" ? { enabled: true, pending: false, closingWeek: "2026-11-30", schedule: "Segunda-feira às 06h", timezone: "America/Sao_Paulo" }
      : path === "/api/legendary-awards" ? baseline
      : { items: [], page: 0, size: 20, totalElements: 0 };
    await route.fulfill({ json: data });
  });
});
test("primeira coleta não inventa vencedor nem trata ausência como zero", async ({ page, isMobile }) => {
  await page.goto("/premiacoes");
  const section = page.getByRole("region", { name: "Fantasma Lendário", exact: true });
  await expect(section.getByText("Aguardando dados para comparação")).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await section.getByRole("button", { name: "Informações sobre Fantasma Lendário" }).click();
  const dialog = page.getByRole("dialog", { name: "Fantasma Lendário" });
  await expect(dialog.getByText("Recorde observado pelo sistema", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/A primeira coleta estabelece/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(section.getByRole("button", { name: "Informações sobre Fantasma Lendário" })).toBeFocused();
  await expect(section.locator(".legendary-card .award-winner")).toHaveCount(0);
  const cards = page.locator(".awards-four > .royale-award");
  await expect(cards).toHaveCount(4);
  const boxes = await cards.evaluateAll(nodes => nodes.map(n => (n as HTMLElement).offsetTop));
  expect(new Set(boxes).size).toBe(isMobile ? 4 : 1);
  await expect(page.locator('.award-03:not(.legendary-card) .award-character')).toHaveAttribute('src', '/assets/royale/phoenix.png');
  const ghost = page.locator('.legendary-card');
  await expect(ghost.locator('.award-character')).toHaveAttribute('src', '/assets/royale/royal-ghost.png');
  if (isMobile) {
    await ghost.tap({ position: { x: 30, y: 30 } });
    expect(await ghost.evaluate(el => el.style.getPropertyValue('--art-x'))).toBe('');
    return;
  }
  await ghost.hover({ position: { x: 30, y: 30 } });
  await expect.poll(() => ghost.evaluate(el => el.style.getPropertyValue('--art-x'))).not.toBe('');
  await page.mouse.move(0, 0);
  await expect.poll(() => ghost.evaluate(el => el.style.getPropertyValue('--art-x'))).toBe('');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ghost.hover({ position: { x: 30, y: 30 } });
  expect(await ghost.evaluate(el => el.style.getPropertyValue('--art-x'))).toBe('');
});
test("mostra superação separada da evolução e consulta semanas anteriores", async ({ page }) => {
  await page.route("**/api/legendary-awards?*", async route => {
    const week = new URL(route.request().url()).searchParams.get("week") || "2026-12-07";
    const data = result(week);
    if (week === "2026-11-30") {
      data.result!.cycle.winnerTag = null;
      data.result!.candidates = [{ ...candidate, position: null, previousRecord: null, improvement: null, eligible: false, reasons: ["Sem base válida na semana anterior"] }];
    }
    await route.fulfill({ json: data });
  });
  await page.goto("/premiacoes/fantasma-lendario");
  const table = page.getByRole("region", { name: "Acompanhamento do Fantasma Lendário" });
  const row = table.getByRole("row").filter({ hasText: "Membro de teste" });
  await expect(row).toContainText("+200"); await expect(row).toContainText("+700");
  await expect(page.getByText("Sem histórico",{exact:true})).not.toBeVisible();
  await page.getByText("Fora da classificação (1)").click();
  await expect(page.getByText("Sem base válida na semana anterior",{exact:true})).toBeVisible();
  await expect(row.getByText("Ver trajetória")).toHaveAttribute("href",/tag=%23AAA.*from=2026-11-30/);
  await expect(page.locator(".legendary-card .award-winner")).toHaveText("Membro de teste");
  await expect(page.locator(".legendary-card")).toContainText("11.000");
  await expect(page.locator(".legendary-section")).not.toContainText(/experimental/i);
  await expect(page.getByRole("button",{name:"Copiar resumo"})).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator(".legendary-section").screenshot({ path: "test-results/legendary-award.png" });
  await page.getByLabel("Encerramento do ciclo").selectOption("2026-11-30");
  await expect(page.locator(".legendary-card")).toContainText("Base registrada para a próxima disputa");
});
test("coleta parcial mostra candidatos sem anunciar vencedor", async ({ page }) => {
  const data = result(); data.result!.cycle.status = "INCOMPLETE"; data.result!.cycle.winnerTag = null;
  data.result!.notice = "Ciclo sem resultado: coleta incompleta ou guerra oficial indisponível.";
  await page.route("**/api/legendary-awards?*", route => route.fulfill({ json: data }));
  await page.goto("/premiacoes/fantasma-lendario");
  await expect(page.getByText("Dados incompletos", { exact: true })).toBeVisible();
  await expect(page.locator(".legendary-card .award-winner")).toHaveCount(0);
  await expect(page.locator(".legendary-card")).toContainText("Sem vencedor neste ciclo");
});
test("erro na consulta permite tentar novamente", async ({ page }) => {
  let fail = true;
  await page.route("**/api/legendary-awards?*", route => fail
    ? route.fulfill({ status: 503, json: { detail: "Consulta temporariamente indisponível" } })
    : route.fulfill({ json: baseline }));
  await page.goto("/premiacoes");
  await expect(page.locator(".awards-four").getByRole("alert")).toContainText("Consulta temporariamente indisponível");
  fail = false;
  await page.locator(".awards-four").getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.locator(".legendary-card")).toContainText("Aguardando dados para comparação");
});

for (const [minutes, delayed] of [[60, false], [61, true]] as const) {
  test(`exibe a coleta real feita ${minutes} minutos antes da virada`, async ({ page }) => {
    const data = result();
    const cycle = data.result!.cycle;
    cycle.recordSource = "WEEKLY_CLOSING";
    cycle.closesAt = "2026-12-07T03:00:00Z";
    const captured = new Date(Date.parse(cycle.closesAt) - minutes * 60_000);
    for (const member of data.result!.candidates) member.capturedAt = captured.toISOString();
    await page.route("**/api/legendary-awards?*", route => route.fulfill({ json: data }));
    await page.goto("/premiacoes/fantasma-lendario");
    const label = page.getByText(/Troféus registrados em/);
    await expect(label).toContainText(minutes === 60 ? "23:00" : "22:59");
    if (delayed) await expect(label).toContainText("Coleta atrasada");
    else await expect(label).not.toContainText("Coleta atrasada");
  });
}

test("administrador registra o elenco uma vez e vê o horário e a validade", async ({ page }) => {
  const receipt = { week: "2026-12-07", windowOpen: true, members: 0, capturedAt: null, valid: false };
  let writes = 0;
  await page.route("**/api/auth/me", route => route.fulfill({json: {username: "admin", roles: ["ADMIN"]}}));
  await page.route("**/api/auth/csrf", route => route.fulfill({json: {headerName:"X-CSRF-TOKEN", token:"test"}}));
  await page.route("**/api/legendary-awards?*", route => route.fulfill({json:{...baseline, recordSource:"WEEKLY_CLOSING"}}));
  await page.route("**/api/legendary-awards/roster", route => {
    if (route.request().method() === "POST") writes++;
    return route.fulfill({json:writes ? {...receipt, capturedAt:"2026-12-07T02:40:00Z",members:42,valid:true} : receipt});
  });
  await page.goto("/premiacoes/fantasma-lendario");
  const button = page.getByRole("button", {name:"Capturar elenco agora"});
  await button.click();
  const panel = page.getByRole("region", {name:"Captura semanal do elenco"});
  await expect(panel).toContainText("23:40");
  await expect(panel).toContainText("42 membros registrados · Válida");
  await expect(button).toBeDisabled();
  await page.reload();
  await expect(button).toBeDisabled();
  expect(writes).toBe(1);
});

test("explica o desempate e abre a semana e o membro da disputa", async ({page}) => {
  const data=result();
  const cycle=data.result!.cycle;
  cycle.recordSource="WEEKLY_CLOSING";
  cycle.closesAt="2026-12-07T03:00:00Z";
  const first={...candidate,capturedAt:"2026-12-07T02:45:00Z",warMedals:1700};
  data.result!.candidates=[first,{...first,tag:"#BBB",position:2,warMedals:1600}];
  await page.route("**/api/legendary-awards?*",route=>route.fulfill({json:data}));
  await page.route("**/api/ladder/timeline?*",route=>route.fulfill({json:{
    tag:"#AAA",members:[{tag:"#AAA",name:first.name,active:true}],start:"2026-11-30T03:00:00Z",end:"2026-12-07T03:00:00Z",
    points:[{capturedAt:first.capturedAt,trophies:first.trophies,source:"Elenco"}],
    closings:[{week:cycle.week,trophies:first.trophies,capturedAt:first.capturedAt,source:cycle.recordSource,era:cycle.recordEra}]
  }}));
  await page.goto("/premiacoes/fantasma-lendario");
  await expect(page.locator(".legendary-card")).toContainText("O desempate foi pelas medalhas de guerra");
  await page.getByRole("link",{name:"Ver trajetória"}).first().click();
  await expect(page.getByLabel("Membro",{exact:true})).toHaveValue("#AAA");
  await expect(page.getByLabel("De",{exact:true})).toHaveValue("2026-11-30");
  await expect(page.getByLabel("Até",{exact:true})).toHaveValue("2026-12-06");
  await expect(page.getByText(/O losango dourado marca/)).toBeVisible();
});

test("abre a gestão pelo cartão mesmo sem projeção tradicional ou ciclo", async ({ page }) => {
  await page.route("**/api/analytics", route => route.fulfill({ status: 503 }));
  await page.goto("/premiacoes");
  await expect(page.getByRole("heading", { name: "Apuração do Fantasma Lendário" })).toHaveCount(0);
  await page.locator(".legendary-card").getByRole("link", { name: /Consultar apuração/ }).click();
  await expect(page).toHaveURL(/\/premiacoes\/fantasma-lendario$/);
  await expect(page.getByRole("heading", { name: "Classificação da semana" })).toBeVisible();
  await expect(page.getByText(/Próxima apuração prevista/)).toBeVisible();
});

test("consulta as classificações publicadas de Mestre e Guardião pela semana do cartão", async ({ page }) => {
  const [master, guardian] = report.highlights;
  const challenger = report.players[2];
  const saved = structuredClone(report);
  const ranking = `rankedCandidates=[${master.playerTag}, ${guardian.playerTag}, ${challenger.tag}]`;
  const awards = [master, guardian].map((h, index) => ({
    ...h, evidence: {...h, result: {...h.result, value: index ? 586 : 3500,
      dataUsed: index ? [ranking] : ["war:1/participant:1:fame=3500,decksUsed=16;source=DIRECT_API", ranking]}}
  }));
  saved.players[2].metrics.guardianDonations = {...guardian.result, value: 500};
  await page.route("**/api/recommendations/awards/" + report.week, r => r.fulfill({json:{evaluationId: "eval-1", awards}}));
  await page.route("**/api/recommendations/evaluations/eval-1", r => r.fulfill({json:{report:saved}}));
  await page.goto("/premiacoes");
  for (const [index, name] of ["Mestre da Guerra", "Guardião da Frota"].entries()) {
    await page.getByRole("link", {name: "Consultar disputa de " + name}).click();
    await expect(page).toHaveURL(new RegExp("week=" + report.week));
    const table = page.getByRole("table", {name: "Resultado da disputa semanal"});
    await expect(table.locator("tbody tr")).toHaveCount(index ? 2 : 3);
    await expect(table.locator("tbody tr").first()).toContainText(index ? "586" : "3.500");
    await expect(table.locator("tbody tr").nth(1)).toContainText(index ? "500" : "3.000");
    if (index) await expect(table).not.toContainText(report.players[0].name);
    await page.getByRole("link", {name:"Voltar às premiações →"}).click();
  }
});

test("exibe todos os membros enquanto aguarda a guerra", async ({ page }) => {
  const data = result();
  data.result!.cycle.status = "AWAITING_WAR";
  data.result!.cycle.winnerTag = null;
  await page.route("**/api/legendary-awards?*", route => route.fulfill({json: data}));
  await page.goto("/premiacoes/fantasma-lendario");
  const list = page.locator(".legendary-classification");
  await expect(list.getByText("Critérios atendidos")).toBeVisible();
  await expect(list.getByText("Sem histórico")).toBeVisible();
  await expect(list.getByRole("table")).toHaveCount(0);
});

test("resumo distingue projeção, evidência formalizada e categoria sem vencedor", async ({page}) => {
  let closed = false;
  const h = report.highlights[1];
  const evidence = {...h, result: {...h.result, value: 586, period: {...h.result.period, basis: "WEEKLY_PEAK_COUNTER_UTC"}}};
  await page.route("**/api/recommendations/awards/" + report.week, route => closed
    ? route.fulfill({json: {awards: [{title: h.title, evidence}]}})
    : route.fulfill({status: 404, json: {detail: "Semana em aberto"}}));
  await page.goto("/premiacoes");
  const cards = page.locator(".awards-four > .royale-award:not(.legendary-card)");
  await expect(cards.getByText(/lidera a projeção/)).toHaveCount(2);
  closed = true;
  await page.reload();
  const guardian = cards.filter({hasText: "Guardião da Frota"});
  const summary = guardian.locator(".legendary-verdict p");
  await expect(summary).toContainText("venceu com um pico observado de 586 doações");
  await expect(page.locator(".awards-four").getByRole("button", {name:"Copiar resumo"})).toHaveCount(0);
});

test("histórico reúne os títulos e abre a apuração original do Fantasma", async ({ page }) => {
  const week = "2026-11-30";
  const ghost = {week, evaluationId:null, finalizedAt:week, title:"FANTASMA_LENDARIO", evidence:{
    official:false, status:"COMPLETE", winner:candidate, baseline:false,
  }};
  const items = [award, ghost, {...ghost, week:"2026-11-23", evidence:{...ghost.evidence, winner:null, baseline:true}}];
  await page.route("**/api/recommendations/awards/history?*", r => {
    const query = new URL(r.request().url()).searchParams;
    const list = items.filter(item => (!query.has("title") || query.get("title") === item.title)
      && (!query.has("tag") || ("winner" in item.evidence && item.evidence.winner?.tag === query.get("tag"))));
    return r.fulfill({json:{items:list, page:0, size:20, totalElements:list.length}});
  });
  await page.route("**/api/legendary-awards?*week=2026-11-30", r => r.fulfill({json:result(week)}));
  await page.goto("/premiacoes");
  const cards = page.locator(".timeline > article");
  await expect(cards).toHaveCount(3);
  await expect(cards.first().getByText("Consultar disputa →")).toBeVisible();
  await expect(cards.nth(1)).not.toContainText(/experimental/i);
  await expect(page.locator(".timeline").getByRole("button", {name:"Copiar resumo"})).toHaveCount(0);
  await expect(cards.nth(1)).toContainText("11.200 troféus");
  await expect(cards.last()).toContainText("Base registrada");
  const filters = page.getByRole("group", {name:"Filtrar histórico de premiações"});
  await filters.getByLabel("Título").selectOption("FANTASMA_LENDARIO");
  await expect(cards).toHaveCount(2);
  await filters.getByLabel("Membro").selectOption("#AAA");
  await expect(cards).toHaveCount(1);
  await filters.getByLabel("Título").selectOption("GUARDIAO_DA_FROTA");
  await expect(page.getByText("Nenhuma premiação encontrada nesta seleção.")).toBeVisible();
  await filters.getByRole("button", {name:"Limpar filtros"}).click();
  await expect(cards).toHaveCount(3);
  await cards.nth(1).getByRole("link", {name:"Apuração original →"}).click();
  await expect(page.getByLabel("Encerramento do ciclo")).toHaveValue(week);
});

for (const [index, slug] of ["mestre-da-guerra", "guardiao-da-frota"].entries()) {
  test(`troca a semana em ${slug} e restaura a seleção ao voltar`, async ({ page }) => {
    const previous = "2026-10-05";
    const current = report.week;
    await page.route("**/api/recommendations/awards/weeks", r => r.fulfill({
      json: {currentWeek: current, publishedWeeks: [current, previous]},
    }));
    for (const [week, value] of [[current, 800], [previous, 586]] as const) {
      const h = report.highlights[index];
      await page.route("**/api/recommendations/awards/" + week, r => r.fulfill({
        json: {evaluationId: week, awards: [{title: h.title, playerTag: h.playerTag,
          evidence: {...h, result: {...h.result, value}}}]},
      }));
      await page.route("**/api/recommendations/evaluations/" + week, r => r.fulfill({json: {report}}));
    }
    await page.goto("/premiacoes/" + slug);
    const selector = page.getByLabel("Semana da premiação");
    const result = page.getByRole("table", {name: "Resultado da disputa semanal"});
    await expect(selector).toHaveValue(current);
    await expect(selector.locator("option")).toHaveCount(2);
    await expect(result).toContainText("800");
    await selector.selectOption(previous);
    await expect(page).toHaveURL(new RegExp(slug + "\\?week=" + previous + "$"));
    await expect(result).toContainText("586");
    await page.reload();
    await expect(selector).toHaveValue(previous);
    await expect(result).toContainText("586");
    await page.goBack();
    await expect(selector).toHaveValue(current);
    await expect(result).toContainText("800");
  });
}
