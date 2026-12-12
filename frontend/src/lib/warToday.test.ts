import { expect, it } from "vitest";
import { currentPeriod, groupDecks } from "./warToday";

it("mantém ausência e contagem inválida separadas de zero e exclui ex-membros", () => {
  const roster = ["zero", "parcial", "completo", "ausente", "inválido"].map(tag => ({ tag, name: tag }));
  const readings = ["zero", "parcial", "completo", "inválido", "saiu"].map((tag, i) => ({
    tag, decksUsedToday: [0, 3, 4, 5, 0][i],
  }));
  const groups = groupDecks(roster, readings);
  expect(groups.waiting.map(p => p.tag)).toEqual(["zero"]);
  expect(groups.started[0].decks).toBe(3);
  expect(groups.done[0].decks).toBe(4);
  expect(groups.unknown.map(p => p.tag)).toEqual(["ausente", "inválido"]);
});

it("aguarda coleta do período de sábado mesmo depois da meia-noite local", () => {
  const now = new Date("2026-12-12T14:00:00Z");
  expect(currentPeriod("2026-12-12T03:16:00Z", 4, now)).toBe(false);
  expect(currentPeriod("2026-12-12T13:00:00Z", 5, now)).toBe(true);
  expect(currentPeriod("2026-12-05T13:00:00Z", 33, now)).toBe(false);
});
