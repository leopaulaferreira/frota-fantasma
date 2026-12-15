package com.frotafantasma.analytics.analytics;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

public final class AnalyticsDtos {
    private AnalyticsDtos() {}
    private static final Pattern SOURCE_MARKER = Pattern.compile(
            "(?:^|[;:])source=(DIRECT_API|ROYALEAPI_IMPORT)(?=$|[;:])");

    static boolean hasSource(List<String> evidence, Origin source) {
        return evidence.stream().anyMatch(entry -> SOURCE_MARKER.matcher(entry).results()
                .anyMatch(match -> match.group(1).equals(source.name())));
    }
    public enum Origin { DIRECT_API, ROYALEAPI_IMPORT, DERIVED, SNAPSHOT_DERIVED, UNAVAILABLE }
    public enum Quality { AVAILABLE, INSUFFICIENT_DATA, INCOMPLETE, UNAVAILABLE }
    public record Period(Instant from, Instant to, String basis) {}
    public record Metric<T>(T value, Origin origin, Quality quality, Period period, int warsConsidered,
                            boolean insufficientSample, boolean incompletePeriod, List<String> dataUsed, String reason) {
        public Metric {
            dataUsed = List.copyOf(dataUsed);
        }

        @JsonProperty(value = "sources", access = JsonProperty.Access.READ_ONLY)
        public List<Origin> sources() {
            var sources = new LinkedHashSet<Origin>();
            for (var source : List.of(Origin.DIRECT_API, Origin.ROYALEAPI_IMPORT)) {
                if (origin == source || hasSource(dataUsed, source)) {
                    sources.add(source);
                }
            }
            return List.copyOf(sources);
        }
    }
    public record WarStats(Long warId, Integer seasonId, Integer sectionIndex, Instant publishedAt,
                           Metric<Integer> points, Metric<Integer> decksUsed, Metric<String> participation, Metric<Integer> rank) {}
    public record DonationPeriod(LocalDate week, Metric<Long> observedDonations, int snapshots, int detectedResets, Metric<Integer> lastCounter, Instant counterCapturedAt, Metric<Integer> peakCounter) {}
    public enum FollowUpReason { WAR, ACTIVITY, INSUFFICIENT_DATA }
    public record PlayerStats(String tag, String name, String role, boolean currentMember,
                              Map<String, Metric<?>> metrics, List<WarStats> wars, List<DonationPeriod> donations,
                              Metric<String> participation, Metric<String> historicalContext,
                              Metric<String> operationalStatus, Metric<Boolean> elderCandidate, List<FollowUpReason> followUpReasons) {
        public PlayerStats { followUpReasons = followUpReasons == null ? List.of() : List.copyOf(followUpReasons); }
    }
    public record Highlight(String title, String playerTag, Metric<?> result) {}
    public record WeekEvolution(LocalDate week, Map<String, Metric<?>> metrics) {}
    public record Report(Instant generatedAt, LocalDate week, String ruleVersion, AnalyticsProperties rules,
                         List<PlayerStats> players, Map<String, Metric<?>> clan,
                         List<Highlight> highlights, List<WeekEvolution> evolution,
                         com.frotafantasma.analytics.recommendation.RecommendationDtos.RuleVersion recommendationRules) {
        public Report(Instant generatedAt, LocalDate week, String ruleVersion, AnalyticsProperties rules,
                      List<PlayerStats> players, Map<String, Metric<?>> clan,
                      List<Highlight> highlights, List<WeekEvolution> evolution) {
            this(generatedAt, week, ruleVersion, rules, players, clan, highlights, evolution, null);
        }
    }
}
