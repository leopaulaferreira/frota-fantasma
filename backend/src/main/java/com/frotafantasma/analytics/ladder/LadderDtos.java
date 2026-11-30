package com.frotafantasma.analytics.ladder;

import java.time.*;
import java.util.*;
public final class LadderDtos {
    private LadderDtos() {}
    public record Run(UUID id, LocalDate referenceDate, String kind, Instant scheduledAt, Instant startedAt,
                      Instant completedAt, String status, boolean rosterLoaded, int attempts, int expected, int collected, int late) {}
    public record Target(String tag,String name,String role) {}
    public record Snapshot(long id, String tag,String name,String role,String profileClanTag,int trophies,
                           LocalDate date,Instant scheduledAt,Instant capturedAt,String kind,boolean weeklyClosing,boolean late,String era) {}
    public record Failure(Instant at,String tag,String code,UUID runId) {}
    public record Monitoring(boolean enabled,Instant nextScheduledAt,Instant firstCollectionAt,List<Run> runs,
                             long totalRuns,int page,List<Failure> failures,List<Target> missingPlayers) {}
    public record Point(LocalDate date,int trophies,boolean closing,boolean weeklyRecord,boolean late,Instant capturedAt,
                        Integer dailyChange,Integer weeklyChange,Integer monthlyChange) {}
    public record Member(String tag,String name,boolean active) {}
    public record Row(String tag,String name,boolean active,Integer startTrophies,Integer endTrophies,Integer netChange,
                      Integer dailyRecord,Integer weeklyRecord,Integer weeklyImprovement,List<Point> points) {}
    public record Best(String tag,String name,int change,LocalDate date) {}
    public record Indicators(Best daily,Best weekly,Best monthly,int gained,int lost,int stable,int comparable,Integer netTotal) {}
    public record Report(LocalDate from,LocalDate to,String monthlyBasis,List<Member> members,List<Row> players,Indicators indicators) {}
}
