package com.frotafantasma.analytics.legendary;

import static com.frotafantasma.analytics.legendary.LegendaryDtos.*;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import static com.frotafantasma.analytics.recommendation.AutomaticAwardsService.ZONE;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class LegendaryRepository {
    private final JdbcTemplate sql;
    private final ObjectMapper json;
    public LegendaryRepository(JdbcTemplate sql, ObjectMapper json) { this.sql = sql; this.json = json; }
    private static Timestamp ts(Instant at) { return at == null ? null : Timestamp.from(at); }
    private static Instant instant(ResultSet r, String name) throws SQLException {
        Timestamp t = r.getTimestamp(name); return t == null ? null : t.toInstant();
    }
    private Cycle cycle(ResultSet r, int row) throws SQLException {
        return new Cycle(r.getObject("week", LocalDate.class), instant(r,"closes_at"), instant(r,"deadline"),
                instant(r,"created_at"), instant(r,"finalized_at"), r.getString("status"),
                LegendaryProperties.Source.valueOf(r.getString("record_source")), r.getString("record_era"),
                instant(r,"era_start"), r.getInt("trophy_limit"), r.getBoolean("official"),
                r.getObject("war_id",Long.class), r.getString("winner_tag"));
    }
    private Snapshot snapshot(ResultSet r, int row) throws SQLException {
        return new Snapshot(r.getString("player_tag"), r.getString("player_name"), r.getString("role"),
                r.getBoolean("full_cycle"), r.getObject("trophies",Integer.class), r.getObject("api_best_trophies",Integer.class),
                r.getObject("record_trophies",Integer.class), instant(r,"captured_at"), r.getString("profile_clan_tag"),
                r.getString("error_code"),r.getInt("attempts"));
    }
    public Optional<Cycle> cycle(String clan, LocalDate week) {
        return sql.query("select * from legendary_cycle where clan_tag=? and week=?",this::cycle,clan,week).stream().findFirst();
    }
    public List<Cycle> pending(String clan) {
        return sql.query("select * from legendary_cycle where clan_tag=? and finalized_at is null order by week",this::cycle,clan);
    }
    public List<LocalDate> weeks(String clan, int page) {
        return sql.query("select week from legendary_cycle where clan_tag=? order by week desc limit 52 offset ?",(r,n)->r.getObject(1,LocalDate.class),clan,(long)page*52);
    }
    public LocalDate latestWeek(String clan) {
        return sql.queryForObject("select max(week) from legendary_cycle where clan_tag=?", LocalDate.class, clan);
    }
    public long count(String clan) { return sql.queryForObject("select count(*) from legendary_cycle where clan_tag=?",Long.class,clan); }
    record Roster(UUID runId, Instant capturedAt, int members, boolean complete) {}
    Roster lastRoster(String clan, Instant cutoff, boolean weekly, int limit) {
        return sql.query("""
            select h.run_id,h.captured_at,count(*) as members,
                bool_and(coalesce(h.trophies between 0 and ?,false)) as complete
            from clan_membership_history h join clan c on c.id=h.clan_id
            join collection_run r on r.id=h.run_id
            where c.tag=? and h.source='DIRECT_API' and r.status='SUCCESS'
                and h.captured_at>=? and h.captured_at<=? and (not ? or h.captured_at<?)
            group by h.captured_at,h.run_id
            order by (not ? or bool_and(coalesce(h.trophies between 0 and ?,false))) desc,
                h.captured_at desc,h.run_id desc limit 1
            """, (r,n)->new Roster(r.getObject(1,UUID.class),r.getTimestamp(2).toInstant(),r.getInt(3),r.getBoolean(4)),
                limit,clan,ts(cutoff.minus(Duration.ofHours(2))),ts(cutoff),weekly,ts(cutoff),weekly,limit)
                .stream().findFirst().orElse(null);
    }
    Instant memberCaptureTime(UUID run) {
        return sql.queryForObject("select captured_at from clan_history where run_id=?", (r,n)->r.getTimestamp(1).toInstant(),run);
    }
    public void create(String clan, Cycle c) {
        sql.update("""
            insert into legendary_cycle(clan_tag,week,closes_at,deadline,created_at,status,record_source,record_era,era_start,trophy_limit,official)
            values (?,?,?,?,?,?,?,?,?,?,?)
            """,clan,c.week(),ts(c.closesAt()),ts(c.deadline()),ts(c.createdAt()),c.status(),c.recordSource().name(),c.recordEra(),ts(c.eraStart()),c.trophyLimit(),c.official());
        // Freeze the last DIRECT_API roster before closure, never an imported or current roster from days later.
        boolean weekly = c.recordSource() == LegendaryProperties.Source.WEEKLY_CLOSING;
        String rosterBounds = weekly ? "[)" : "[]";
        Instant start = c.closesAt().minus(Duration.ofDays(7));
        Roster roster = lastRoster(clan,c.closesAt(),weekly,c.trophyLimit());
        if (roster == null) return;
        sql.update("""
            insert into legendary_snapshot(clan_tag,week,player_tag,player_name,role,full_cycle)
            select ?,?,p.player_tag,coalesce(h.name,p.player_tag),h.role,
                exists(select 1 from clan_membership_history b where b.clan_id=h.clan_id and b.player_id=h.player_id
                    and b.source='DIRECT_API' and b.captured_at <@ tstzrange(?,?,?))
                and not exists(select 1 from membership_event e where e.clan_id=h.clan_id and e.player_id=h.player_id
                    and e.type in ('JOIN','LEAVE') and e.observed_at <@ tstzrange(?,?,?))
            from clan_membership_history h join clan c on c.id=h.clan_id join player p on p.id=h.player_id
            where c.tag=? and h.source='DIRECT_API' and h.run_id=?
            """, clan, c.week(), ts(start.minus(Duration.ofHours(2))), ts(start), rosterBounds,
                ts(start), ts(weekly ? c.closesAt() : c.createdAt()), weekly ? "[)" : "(]", clan, roster.runId());
        if (c.recordSource() == LegendaryProperties.Source.WEEKLY_CLOSING) {
            captureClosingRoster(clan, c, roster.runId());
        }
    }
    private void captureClosingRoster(String clan, Cycle cycle, UUID runId) {
        sql.update("""
            with closing_roster as (
                select h.trophies, h.captured_at, p.player_tag
                from clan_membership_history h join player p on p.id=h.player_id
                join clan c on c.id=h.clan_id
                where c.tag=? and h.source='DIRECT_API' and h.run_id=?
            )
            update legendary_snapshot s
            set trophies=r.trophies, captured_at=r.captured_at, profile_clan_tag=s.clan_tag,
                record_trophies=greatest(r.trophies, (
                    select max(previous.record_trophies) from legendary_snapshot previous
                    join legendary_cycle prior using(clan_tag,week)
                    where previous.clan_tag=s.clan_tag and previous.player_tag=s.player_tag and previous.week<s.week
                        and prior.record_source='WEEKLY_CLOSING' and prior.record_era=? and prior.era_start=?
                        and (prior.closes_at at time zone 'America/Sao_Paulo')::time = ?
                ))
            from closing_roster r
            where s.clan_tag=? and s.week=? and s.player_tag=r.player_tag
                and r.trophies between 0 and ?
            """, clan, runId, cycle.recordEra(), ts(cycle.eraStart()), closingTime(cycle), clan, cycle.week(), cycle.trophyLimit());
    }
    public List<Snapshot> snapshots(String clan, LocalDate week) {
        return sql.query("select * from legendary_snapshot where clan_tag=? and week=? order by player_tag",this::snapshot,clan,week);
    }
    private static LocalTime closingTime(Cycle cycle) {
        return cycle.closesAt().atZone(ZONE).toLocalTime();
    }
    private Object[] historyArgs(String clan, Cycle c, String tag) {
        return new Object[]{clan,tag,c.week(),c.recordSource().name(),c.recordEra(),ts(c.eraStart()),closingTime(c)};
    }
    private static final String HISTORY = """
        from legendary_snapshot s join legendary_cycle c using(clan_tag,week)
        where s.clan_tag=? and s.player_tag=? and s.week<? and c.record_source=? and c.record_era=? and c.era_start=?
            and (c.closes_at at time zone 'America/Sao_Paulo')::time = ?
        """;
    public Integer highWater(String clan, Cycle c, String tag) {
        return sql.queryForObject("select max(s.record_trophies) " + HISTORY,Integer.class,historyArgs(clan,c,tag));
    }
    public Snapshot previous(String clan, Cycle c, String tag) {
        return sql.query("select s.* " + HISTORY + " and s.week=(?::date - 7)",this::snapshot,
                clan,tag,c.week(),c.recordSource().name(),c.recordEra(),ts(c.eraStart()),closingTime(c),c.week()).stream().findFirst().orElse(null);
    }
    public Integer observedPeak(String clan, Cycle c, String tag, Instant at) {
        return sql.queryForObject("""
            select max(h.trophies) from clan_membership_history h join player p on p.id=h.player_id join clan c on c.id=h.clan_id
            where c.tag=? and p.player_tag=? and h.source='DIRECT_API' and h.captured_at>=? and h.captured_at<=?
                and h.trophies>=0
            """,Integer.class,clan,tag,ts(c.eraStart()),ts(at));
    }
    public void captured(String clan, Cycle c, Snapshot s) {
        sql.update("""
            update legendary_snapshot set player_name=?,trophies=?,api_best_trophies=?,record_trophies=?,captured_at=?,profile_clan_tag=?,
                error_code=null,attempts=attempts+1,full_cycle=full_cycle and not exists(
                    select 1 from membership_event e join player p on p.id=e.player_id join clan c on c.id=e.clan_id
                    where c.tag=? and p.player_tag=? and e.type in ('JOIN','LEAVE') and e.observed_at>? and e.observed_at<=?)
            where clan_tag=? and week=? and player_tag=? and captured_at is null
            """,s.name(),s.trophies(),s.apiBestTrophies(),s.recordTrophies(),ts(s.capturedAt()),s.profileClanTag(),
                clan,s.tag(),ts(c.closesAt().minus(Duration.ofDays(7))),ts(s.capturedAt()),clan,c.week(),s.tag());
    }
    public void failed(String clan, LocalDate week, String tag, String code) {
        sql.update("update legendary_snapshot set error_code=?,attempts=attempts+1 where clan_tag=? and week=? and player_tag=? and captured_at is null",code,clan,week,tag);
    }
    public Long war(String clan, Cycle c) {
        var ids=sql.query("""
            select w.id from war w join clan c on c.id=w.clan_id where c.tag=? and w.source='DIRECT_API'
                and w.published_at>=? and w.published_at<? order by w.published_at
            """,(r,n)->r.getLong(1),clan,ts(Cycle.assessmentAt(c.week())),ts(Cycle.assessmentAt(c.week().plusWeeks(1))));
        return ids.size()==1 ? ids.getFirst() : null;
    }
    public Map<String,WarScore> scores(String clan, LocalDate week, Long war) {
        Map<String,WarScore> result=new HashMap<>();
        if (war == null) return result;
        sql.query("""
            with official_list as (
                select standing->'clan'->'participants' as members
                from war w, jsonb_array_elements(w.payload->'standings') standing
                where w.id=? and standing->'clan'->>'tag'=?
            )
            select s.player_tag, wp.contribution, wp.decks_used,
                wp.id is null and jsonb_array_length(l.members)>0
                    and not (l.members @> jsonb_build_array(jsonb_build_object('tag', s.player_tag))) as absent
            from legendary_snapshot s join player p on p.player_tag=s.player_tag
            left join war_participant wp on wp.player_id=p.id and wp.war_id=? and wp.source='DIRECT_API'
            left join official_list l on true
            where s.clan_tag=? and s.week=?
            """, r -> { result.put(r.getString(1), new WarScore(r.getObject(2,Integer.class),
                    r.getObject(3,Integer.class), r.getBoolean(4))); }, war, clan, war, clan, week);
        return result;
    }
    public void awaitingWar(String clan, LocalDate week) {
        sql.update("update legendary_cycle set status='AWAITING_WAR' where clan_tag=? and week=?",clan,week);
    }
    public void finish(String clan, Result result) {
        var c=result.cycle();
        sql.update("update legendary_cycle set status=?,finalized_at=?,war_id=?,winner_tag=?,result=?::jsonb where clan_tag=? and week=? and finalized_at is null",
                c.status(),ts(c.finalizedAt()),c.warId(),c.winnerTag(),encode(result),clan,c.week());
    }
    public Optional<Result> stored(String clan, LocalDate week) {
        return sql.query("select result from legendary_cycle where clan_tag=? and week=? and result is not null",(r,n)->decode(r.getString(1)),clan,week).stream().findFirst();
    }
    private String encode(Result result) {
        try { return json.writeValueAsString(result); } catch(JsonProcessingException e) { throw new IllegalStateException(e); }
    }
    private Result decode(String value) {
        try { return json.readValue(value,Result.class); } catch(JsonProcessingException e) { throw new IllegalStateException(e); }
    }
}
