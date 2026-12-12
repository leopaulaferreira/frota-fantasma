export type Member = { tag: string; name: string };
export type Participant = { tag: string; decksUsedToday?: number | null };
export type DeckRow = Member & { decks: number | null };

const localDay = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Sao_Paulo", weekday: "short", year: "numeric", month: "numeric", day: "numeric",
});
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function currentPeriod(capturedAt: string, period: number | null, now = new Date()) {
  const captured = new Date(capturedAt);
  if (localDay.format(captured) !== localDay.format(now) || period === null) return false;
  const weekday = localDay.formatToParts(now).find(part => part.type === "weekday")?.value;
  return weekdays[period % 7] === weekday;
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
