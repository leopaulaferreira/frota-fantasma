export type Member = { tag: string; name: string };
export type DeckRow = Member & { decks: number | null; dailyPoints?: number | null };

const weekdays = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

export function periodWeekday(period: number | null) {
  return period === null ? undefined : weekdays[period % 7];
}

export function deckStatus(decks: number | null | undefined) {
  if (decks == null || !Number.isInteger(decks) || decks < 0 || decks > 4) return "unknown";
  if (decks === 0) return "waiting";
  return decks === 4 ? "done" : "started";
}

export function groupDecks(roster: DeckRow[]) {
  const groups: Record<"waiting" | "started" | "done" | "unknown", DeckRow[]> = {
    waiting: [], started: [], done: [], unknown: [],
  };
  for (const member of [...roster].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))) {
    const group = deckStatus(member.decks);
    groups[group].push(group === "unknown" ? { ...member, decks: null } : member);
  }
  return groups;
}
