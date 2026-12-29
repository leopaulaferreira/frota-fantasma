import { useQuery } from "@tanstack/react-query";
import { api, ApiError, type Highlight, type Report } from "./api";
import { peakCapture } from "./donationHistory";

export type WeeklyTitle = "CAPITAO_DA_GUERRA" | "GUARDIAO_DA_FROTA";
type Batch = {
  evaluationId: string;
  awards: { title: string; playerTag: string; evidence: Highlight }[];
};

export function weeklyAwardPath(title: string, week: string) {
  return (
    "/premiacoes/" +
    (title === "CAPITAO_DA_GUERRA" ? "mestre-da-guerra" : "guardiao-da-frota") +
    "?week=" +
    encodeURIComponent(week)
  );
}

export function useWeeklyBatch(week?: string) {
  return useQuery({
    queryKey: ["weekly-award-batch", week],
    enabled: Boolean(week),
    refetchInterval: 60000,
    queryFn: async () => {
      try {
        return await api<Batch>("/recommendations/awards/" + week);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });
}

export function awardStandings(
  h: Highlight,
  report: Report,
  master?: string | null,
) {
  // The saved award order is authoritative, especially for historical rule versions.
  const list = h.result.dataUsed.find(
    (s) => s.startsWith("rankedCandidates=[") && s.endsWith("]"),
  );
  const tags = list
    ? list.slice("rankedCandidates=[".length, -1).split(", ").filter(Boolean)
    : [];
  const ordered = [
    ...new Set([h.playerTag, ...tags].filter((tag): tag is string => !!tag)),
  ];
  const warId = h.result.dataUsed
    .map((s) => /^war:(\d+)\/participant:/.exec(s))
    .find(Boolean)?.[1];
  const players = new Map(report.players.map((p) => [p.tag, p]));
  const guardian = h.title === "GUARDIAO_DA_FROTA";
  return ordered
    .filter((tag) => !guardian || tag !== master || tag === h.playerTag)
    .map((tag) => {
      const p = players.get(tag);
      const war = p?.wars.find((w) => String(w.warId) === warId);
      const donation = p?.metrics.guardianDonations;
      const sameCycle =
        donation &&
        donation.period.from === h.result.period.from &&
        donation.period.to === h.result.period.to &&
        donation.period.basis === h.result.period.basis;
      const metric =
        tag === h.playerTag
          ? h.result
          : guardian
            ? sameCycle
              ? donation
              : undefined
            : war?.points;
      const savedDecks =
        tag === h.playerTag
          ? /\bdecks=(\d+)/.exec(h.result.reason)?.[1]
          : undefined;
      return {
        tag,
        name: p?.name || tag,
        value: typeof metric?.value === "number" ? metric.value : null,
        decks: savedDecks ? Number(savedDecks) : war?.decksUsed.value,
        captured: metric && guardian ? peakCapture(metric) : null,
      };
    });
}
