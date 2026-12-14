export type Member = { tag: string; name: string };
export type DeckRow = Member & { decks: number | null };

const weekdays = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

export function periodWeekday(period: number | null) {
  return period === null ? undefined : weekdays[period % 7];
}

export function groupDecks(roster: DeckRow[]) {
  const groups: Record<"waiting" | "started" | "done" | "unknown", DeckRow[]> = {
    waiting: [], started: [], done: [], unknown: [],
  };
  for (const member of [...roster].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))) {
    const value = member.decks;
    const decks = typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 4 ? value : null;
    const group = decks === null ? "unknown" : decks === 4 ? "done" : decks === 0 ? "waiting" : "started";
    groups[group].push({ ...member, decks });
  }
  return groups;
}
