package com.frotafantasma.analytics.analytics;

import static com.frotafantasma.analytics.analytics.AnalyticsDtos.*;
import com.frotafantasma.analytics.entity.ClanMembershipSnapshot;
import com.frotafantasma.analytics.entity.MembershipEvent;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.DayOfWeek;
import java.time.temporal.TemporalAdjusters;
import java.util.*;

/** Observed lower bounds, never an invented total for an unobserved part of a week. */
public final class DonationCalculator {
    private DonationCalculator() {}
    public static LocalDate week(Instant date, ZoneId zone) {
        return date.atZone(zone).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }
    public static List<DonationPeriod> calculate(List<ClanMembershipSnapshot> snapshots,
                                                 List<MembershipEvent> events, ZoneId zone, Instant cutoff) {
        return calculate(snapshots, events, zone, cutoff, Map.of());
    }

    // Compare consecutive official rosters, counting only members present in both.
    static Map<LocalDate, Instant> observedResets(List<ClanMembershipSnapshot> snapshots, Instant cutoff) {
        var rosters = new TreeMap<Instant, Map<Long, Integer>>();
        for (var s : snapshots) {
            if ("DIRECT_API".equals(s.getSource()) && valid(s.getDonations()) && s.getCapturedAt().isBefore(cutoff))
                rosters.computeIfAbsent(s.getCapturedAt(), k -> new HashMap<>()).put(s.getPlayerId(), s.getDonations());
        }
        var resets = new HashMap<LocalDate, Instant>();
        Map<Long, Integer> previous = Map.of();
        for (var roster : rosters.entrySet()) {
            var utc = roster.getKey().atZone(java.time.ZoneOffset.UTC);
            if (utc.getDayOfWeek() == DayOfWeek.MONDAY) {
                int positive = 0, drops = 0;
                for (var member : roster.getValue().entrySet()) {
                    int before = previous.getOrDefault(member.getKey(), 0);
                    if (before > 0) {
                        positive++;
                        if (member.getValue() < before) drops++;
                    }
                }
                if (drops >= 2 && drops * 2 > positive)
                    resets.putIfAbsent(utc.toLocalDate(), roster.getKey());
            }
            previous = roster.getValue();
        }
        return resets;
    }

    private static LocalDate donationWeek(Instant at, ZoneId zone, Map<LocalDate, Instant> resetsByWeek) {
        LocalDate key = week(at, zone);
        Instant boundary = resetsByWeek.get(key);
        Instant nextBoundary = resetsByWeek.get(key.plusWeeks(1));
        if (boundary != null && at.isBefore(boundary)) key = key.minusWeeks(1);
        else if (nextBoundary != null && !at.isBefore(nextBoundary)) key = key.plusWeeks(1);
        return key;
    }

    /** Sum one observed peak per donation cycle, using the same reset boundaries as Guardião. */
    public record SeasonDonations(long total, int weeks) {}
    public static Map<Long, SeasonDonations> seasonPeaks(List<ClanMembershipSnapshot> snapshots, ZoneId zone,
            LocalDate firstWeek, LocalDate endWeek, Instant cutoff) {
        var resets = observedResets(snapshots, cutoff);
        var peaks = new HashMap<Long, Map<LocalDate, Integer>>();
        for (var snapshot : snapshots) {
            if (!valid(snapshot.getDonations()) || !snapshot.getCapturedAt().isBefore(cutoff)) continue;
            var week = donationWeek(snapshot.getCapturedAt(), zone, resets);
            if (!week.isBefore(firstWeek) && week.isBefore(endWeek))
                peaks.computeIfAbsent(snapshot.getPlayerId(), id -> new HashMap<>())
                        .merge(week, snapshot.getDonations(), Math::max);
        }
        var result = new HashMap<Long, SeasonDonations>();
        peaks.forEach((id, weeks) -> result.put(id,
                new SeasonDonations(weeks.values().stream().mapToLong(Integer::longValue).sum(), weeks.size())));
        return result;
    }

    static List<DonationPeriod> calculate(List<ClanMembershipSnapshot> snapshots,
            List<MembershipEvent> events, ZoneId zone, Instant cutoff, Map<LocalDate, Instant> resetsByWeek) {
        var grouped = new TreeMap<LocalDate, List<ClanMembershipSnapshot>>();
        for (var s : snapshots) {
            Instant at = s.getCapturedAt();
            if (!at.isBefore(cutoff)) continue;
            LocalDate key = donationWeek(at, zone, resetsByWeek);
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(s);
        }
        var result = new ArrayList<DonationPeriod>();
        ClanMembershipSnapshot precedingWeek = null;
        for (var entry : grouped.entrySet()) {
            var rows = entry.getValue().stream().sorted(Comparator.comparing(ClanMembershipSnapshot::getCapturedAt)
                    .thenComparing(ClanMembershipSnapshot::getId)).toList();
            long total = 0; int comparisons = 0, resets = 0;
            var evidence = new ArrayList<String>();
            var first = rows.getFirst();
            if (precedingWeek != null && valid(precedingWeek.getDonations()) && valid(first.getDonations())
                    && first.getDonations() < precedingWeek.getDonations()
                    && sameEpisode(events, precedingWeek.getCapturedAt(), first.getCapturedAt())) {
                resets++;
                evidence.add("boundarySnapshot:" + precedingWeek.getId() + ";" + precedingWeek.provenance() + ":donations=" + precedingWeek.getDonations() + "; reset observado, sem creditar diferença entre semanas");
            }
            ClanMembershipSnapshot previous = null;
            for (var row : rows) {
                evidence.add("membership:" + row.getId() + "@" + row.getCapturedAt() + ";" + row.provenance() + ":donations=" + row.getDonations());
                if (previous != null && valid(previous.getDonations()) && valid(row.getDonations())) {
                    Instant from = previous.getCapturedAt();
                    if (sameEpisode(events, from, row.getCapturedAt()) && row.getCapturedAt().isAfter(from)) {
                        int delta = row.getDonations() - previous.getDonations();
                        total += delta >= 0 ? delta : row.getDonations();
                        if (delta < 0) resets++;
                        comparisons++;
                    }
                }
                previous = row;
            }
            Instant start = resetsByWeek.getOrDefault(entry.getKey(), entry.getKey().atStartOfDay(zone).toInstant());
            LocalDate next = entry.getKey().plusWeeks(1);
            Instant end = resetsByWeek.getOrDefault(next, next.atStartOfDay(zone).toInstant());
            String reason = "Limite inferior observado: soma de diferenças positivas; queda do contador inicia novo segmento e soma o valor pós-reset. "
                    + "Não soma o primeiro contador nem diferenças entre semanas ou reingressos. "
                    + "Lacunas e resets ocultos impedem garantir o total exato; período incompleto.";
            var last = rows.getLast();
            Instant episodeFrom=precedingWeek==null?first.getCapturedAt():precedingWeek.getCapturedAt();
            events.stream().filter(e->("JOIN".equals(e.getType()) || "LEAVE".equals(e.getType()))
                    && !e.getObservedAt().isBefore(episodeFrom) && !e.getObservedAt().isAfter(last.getCapturedAt()))
                    .forEach(e->evidence.add("membershipEvent:"+e.getId()+":"+e.getType()+"@"+e.getObservedAt()+";source=DIRECT_API"));
            Integer counter = valid(last.getDonations()) ? last.getDonations() : null;
            var lastCounter = new Metric<>(counter, Origin.valueOf(last.getSource()),
                    counter == null ? Quality.INSUFFICIENT_DATA : last.getBatchId()!=null?Quality.INCOMPLETE:Quality.AVAILABLE,
                    new Period(last.getCapturedAt(), last.getCapturedAt(), "MEMBERSHIP_SNAPSHOT"), 0,
                    counter == null, last.getBatchId()!=null,
                    List.of("membership:" + last.getId() + "@" + last.getCapturedAt() + ";" + last.provenance() + ":donations=" + last.getDonations()),
                    "Último contador de doações coletado nesta semana. É o número informado pelo jogo naquele instante; não comprova o total da semana nem o horário do reset.");
            var peak = rows.stream().filter(r -> valid(r.getDonations()) && "DIRECT_API".equals(r.getSource()))
                    .max(Comparator.comparing(ClanMembershipSnapshot::getDonations)
                            .thenComparing(ClanMembershipSnapshot::getCapturedAt)).orElse(null);
            var peakCounter = new Metric<Integer>(peak == null ? null : peak.getDonations(), Origin.SNAPSHOT_DERIVED,
                    peak == null ? Quality.INSUFFICIENT_DATA : Quality.INCOMPLETE,
                    new Period(start, end, "WEEKLY_PEAK_COUNTER_" + zone), 0, peak == null, true,
                    peak == null ? List.of() : List.of("membership:" + peak.getId() + "@" + peak.getCapturedAt() + ";" + peak.provenance() + ":donations=" + peak.getDonations()),
                    "Maior contador oficial coletado na semana, preservado mesmo após reset. Não é soma de diferenças nem contador atual; lacunas podem ocultar um pico maior. Não soma segmentos de reset ou reingresso.");
            result.add(new DonationPeriod(entry.getKey(), new Metric<>(comparisons == 0 ? null : total,
                    Origin.SNAPSHOT_DERIVED, comparisons == 0 ? Quality.INSUFFICIENT_DATA : Quality.INCOMPLETE,
                    new Period(start, end, "CALENDAR_WEEK_" + zone), 0, comparisons == 0, true, evidence, reason), rows.size(), resets, lastCounter, last.getCapturedAt(), peakCounter));
            precedingWeek = rows.getLast();
        }
        return List.copyOf(result);
    }
    private static boolean valid(Integer value) { return value != null && value >= 0; }
    private static boolean sameEpisode(List<MembershipEvent> events, Instant from, Instant to) {
        return events.stream().noneMatch(e -> ("JOIN".equals(e.getType()) || "LEAVE".equals(e.getType()))
                && e.getObservedAt().isAfter(from) && !e.getObservedAt().isAfter(to));
    }
}
