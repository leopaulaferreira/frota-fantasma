import { expect, it } from "vitest";
import { captureIsToday, periodWeekday, groupDecks } from "./warToday";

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

it("exibe a coleta de domingo à 01h09 ainda no dia de batalha de sábado", () => {
  const now = new Date("2026-12-13T04:10:00Z");
  expect(captureIsToday("2026-12-13T04:09:35Z", now)).toBe(true);
  expect(periodWeekday(5)).toBe("sábado");
  expect(periodWeekday(6)).toBe("domingo");
  expect(captureIsToday("2026-12-13T02:59:00Z", now)).toBe(false);
});
