import { expect, it } from "vitest";
import { periodWeekday, groupDecks } from "./warToday";

it("separa ausências de leitura de zero e identifica o uso parcial", () => {
  const groups = groupDecks([0, 3, 4, null, 5].map((decks, i) => ({ tag: String(i), name: String(i), decks })));
  expect(groups.waiting.map(p => p.decks)).toEqual([0]);
  expect(groups.started.map(p => p.decks)).toEqual([3]);
  expect(groups.done.map(p => p.decks)).toEqual([4]);
  expect(groups.unknown).toHaveLength(2);
});

it("mantém o dia oficial na virada e nas semanas seguintes", () => {
  expect(periodWeekday(5)).toBe("sábado");
  expect(periodWeekday(6)).toBe("domingo");
  expect(periodWeekday(33)).toBe("sábado");
});
