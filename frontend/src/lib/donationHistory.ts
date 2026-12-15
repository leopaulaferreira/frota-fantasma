import { num, type Metric, type Player } from "./api";
import { shiftWeek } from "./weeks";
export function donationWeeks(currentWeek: string) {
  return Array.from({ length: 6 }, (_, index) =>
    shiftWeek(currentWeek, index - 5),
  );
}
export function observedWindow(player: Player, weeks: string[]) {
  const values = weeks
    .map((week) => {
      const period = player.donations.find((p) => p.week === week);
      return period ? num(period.observedDonations) : null;
    })
    .filter((value): value is number => value !== null);
  return {
    total: values.length ? values.reduce((sum, n) => sum + n, 0) : null,
    knownWeeks: values.length,
  };
}

export function regularityWeeks(referenceWeek: string) {
  return [-4, -3, -2, -1].map(offset => shiftWeek(referenceWeek, offset));
}

export function donationRegularity(player: Player, weeks: string[]) {
  const values = weeks.map(week => num(player.donations.find(d => d.week === week)?.observedDonations));
  return {
    values,
    observed: values.filter(value => value !== null).length,
    positive: values.filter(value => value !== null && value > 0).length,
  };
}

// Published awards preserve their original membership evidence, including corrected closures.
export function peakCapture(metric: Metric): string | null {
  if (!metric.period?.basis.startsWith("WEEKLY_PEAK_COUNTER") || typeof metric.value !== "number") return null;
  for (const entry of metric.dataUsed || []) {
    const match = /^membership:\d+@([^;]+);source=DIRECT_API:donations=(\d+)$/.exec(entry);
    if (match && Number(match[2]) === metric.value && Number.isFinite(Date.parse(match[1]))) return match[1];
  }
  return null;
}
