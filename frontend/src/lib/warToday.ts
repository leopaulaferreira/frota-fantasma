export type Member = { tag: string; name: string };
export type Participant = { tag: string; decksUsedToday?: number | null };
export type DeckRow = Member & { decks: number | null };

const localDay = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", dateStyle: "short",
});
const weekdays = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

export function captureIsToday(capturedAt: string, now: Date) {
  return localDay.format(new Date(capturedAt)) === localDay.format(now);
}

export function periodWeekday(period: number | null) {
  return period === null ? undefined : weekdays[period % 7];
}

export function groupDecks(roster: Member[], participants: Participant[]) {
  const readings = new Map(participants.map(p => [p.tag, p.decksUsedToday]));
  const groups: Record<"waiting" | "started" | "done" | "unknown", DeckRow[]> = {
    waiting: [], started: [], done: [], unknown: [],
  };
  for (const member of [...roster].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))) {
    const value = readings.get(member.tag);
    const decks = typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 4 ? value : null;
    const group = decks === null ? "unknown" : decks === 4 ? "done" : decks === 0 ? "waiting" : "started";
    groups[group].push({ ...member, decks });
  }
  return groups;
}
