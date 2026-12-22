package com.frotafantasma.analytics.controller;

import com.frotafantasma.analytics.config.ClashRoyaleProperties;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;

@RestController
@RequestMapping("/api/wars/season")
public class WarSeasonController {
    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    private final JdbcTemplate db;
    private final ClashRoyaleProperties config;

    public WarSeasonController(JdbcTemplate db, ClashRoyaleProperties config) {
        this.db = db;
        this.config = config;
    }

    public record Member(String tag, String name, Integer decks, Integer dailyPoints) {}
    public record Day(int period, String type, Instant capturedAt, Instant rosterAt, List<Member> members) {}
    public record FinalScore(String tag, String name, Integer medals, Integer decks) {}
    public record Season(LocalDate start, int latestPeriod, List<Day> days, Map<Integer,List<FinalScore>> closings) {}
    private record Anchor(long clan, int period, Instant capturedAt) {}

    @GetMapping
    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Season read() {
        var anchor = db.query("""
                select s.clan_id, s.period_index, s.captured_at from river_race_snapshot s
                join clan c on c.id=s.clan_id where c.tag=? and s.period_index>=0
                order by s.captured_at desc, s.id desc limit 1
                """, (rs,n) -> new Anchor(rs.getLong(1), rs.getInt(2), rs.getTimestamp(3).toInstant()),
                config.clanTag()).stream().findFirst();
        if (anchor.isEmpty()) return new Season(null, -1, List.of(), Map.of());
        var latest = anchor.get();
        var weekday = DayOfWeek.of(latest.period() % 7 + 1);
        var start = latest.capturedAt().atZone(ZONE).toLocalDate()
                .with(TemporalAdjusters.previousOrSame(weekday)).minusDays(latest.period());
        Map<Integer,Day> days = new LinkedHashMap<>();
        db.query("""
                with snapshots as (
                    select id, period_index, period_type, captured_at, payload, clan_id
                    from river_race_snapshot
                    where clan_id=? and captured_at>=? and period_index between 0 and ?
                      and (captured_at at time zone 'America/Sao_Paulo')::date - ?::date - period_index between 0 and 1
                ), daily as (
                    select distinct on (period_index) * from snapshots
                    order by period_index, captured_at desc, id desc
                ), baseline as (
                    select distinct on (s.period_index, p.tag) s.period_index, p.tag, p.fame
                    from snapshots s
                    cross join lateral jsonb_to_recordset(nullif(s.payload->'clan'->'participants','null'::jsonb))
                        as p(tag text, fame int, "decksUsedToday" int)
                    where lower(s.period_type) in ('warday','colosseum')
                      and p."decksUsedToday"=0 and p.fame>=0
                    order by s.period_index, p.tag, s.captured_at desc, s.id desc
                )
                select d.period_index,d.period_type,d.captured_at,r.captured_at as roster_at,
                       p.player_tag,h.name,reading."decksUsedToday" as decks,
                       case when reading."decksUsedToday" between 0 and 4 and reading.fame>=b.fame
                            then reading.fame-b.fame end as daily_points
                from daily d
                left join lateral (
                    select m.run_id,m.captured_at from clan_membership_history m
                    join collection_run cr on cr.id=m.run_id and cr.status='SUCCESS'
                    where m.clan_id=d.clan_id and m.source='DIRECT_API' and m.captured_at<=d.captured_at
                      and (m.captured_at at time zone 'America/Sao_Paulo')::date >= ?::date + d.period_index
                    order by m.captured_at desc,m.id desc limit 1
                ) r on true
                left join clan_membership_history h on h.run_id=r.run_id and h.clan_id=d.clan_id
                left join player p on p.id=h.player_id
                left join lateral jsonb_to_recordset(nullif(d.payload->'clan'->'participants','null'::jsonb))
                    as reading(tag text, fame int, "decksUsedToday" int) on reading.tag=p.player_tag
                left join baseline b on b.period_index=d.period_index and b.tag=reading.tag
                order by d.period_index,h.name,p.player_tag
                """, rs -> {
            int period = rs.getInt("period_index");
            var day = days.get(period);
            if (day == null) {
                var rosterAt = rs.getTimestamp("roster_at");
                day = new Day(period, rs.getString("period_type"), rs.getTimestamp("captured_at").toInstant(),
                        rosterAt == null ? null : rosterAt.toInstant(), new ArrayList<>());
                days.put(period, day);
            }
            if (rs.getString("player_tag") != null) day.members().add(new Member(rs.getString("player_tag"),
                    rs.getString("name"), rs.getObject("decks", Integer.class), rs.getObject("daily_points", Integer.class)));
        }, latest.clan(), java.sql.Timestamp.from(start.atStartOfDay(ZONE).toInstant()), latest.period(), start, start);
        return new Season(start, latest.period(), List.copyOf(days.values()), closings(latest.clan(), start, latest.period() / 7));
    }

    private Map<Integer,List<FinalScore>> closings(long clan, LocalDate start, int lastSection) {
        Map<Integer,List<FinalScore>> results = new HashMap<>();
        db.query("""
                with published as (
                    select w.id, w.section_index, count(*) over (partition by w.section_index) as matches
                    from war w
                    where w.clan_id=? and w.source='DIRECT_API' and w.section_index between 0 and ?
                      and (w.published_at at time zone 'America/Sao_Paulo')::date
                          between ?::date + 7*(w.section_index+1) and ?::date + 7*(w.section_index+1) + 6
                )
                select w.section_index, p.player_tag, coalesce(wp.name,p.name,p.player_tag) as name, wp.contribution, wp.decks_used
                from published w
                left join war_participant wp on wp.war_id=w.id and wp.source='DIRECT_API'
                left join player p on p.id=wp.player_id
                where w.matches=1
                """, rs -> {
            var scores = results.computeIfAbsent(rs.getInt("section_index"), key -> new ArrayList<>());
            String tag = rs.getString("player_tag");
            if (tag != null) scores.add(new FinalScore(tag, rs.getString("name"),
                    rs.getObject("contribution", Integer.class), rs.getObject("decks_used", Integer.class)));
        }, clan, lastSection, start, start);
        return results;
    }
}
