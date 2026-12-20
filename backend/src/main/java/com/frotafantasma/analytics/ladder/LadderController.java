package com.frotafantasma.analytics.ladder;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import com.frotafantasma.analytics.config.ClashRoyaleProperties;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import jakarta.validation.constraints.*;
@RestController
@RequestMapping("/api/ladder")
public class LadderController {
    private final LadderService service;
    private final LadderRepository repository;
    private final ClashRoyaleProperties api;
    private final JdbcTemplate sql;
    private final Clock clock;
    public LadderController(LadderService service,LadderRepository repository,ClashRoyaleProperties api,JdbcTemplate sql,Clock clock) {
        this.service=service;this.repository=repository;this.api=api;this.sql=sql;this.clock=clock;
    }
    @GetMapping("/monitoring") public LadderDtos.Monitoring monitoring(@RequestParam(defaultValue="0") @Min(0) @Max(10000) int page) { return service.monitoring(page); }
    @PostMapping("/collect") public LadderDtos.Monitoring collect() { service.collect();return service.monitoring(0); }
    public record Closing(String tag,LocalDate week,int trophies,String source,String era,Instant capturedAt) {}
    public record History(LocalDate from,LocalDate to,List<LadderDtos.Member> members,List<LadderDtos.Snapshot> daily,List<Closing> closings) {}
    public record Observation(Instant capturedAt,int trophies,String source) {}
    public record Climber(String tag, String name, int firstTrophies, int lastTrophies) {
        int gain() { return lastTrophies - firstTrophies; }
    }
    public record ClanClimb(Instant firstAt, Instant lastAt, int compared, List<Climber> leaders, List<Climber> ranking) {}
    public record Timeline(Instant start,Instant end,String tag,List<LadderDtos.Member> members,
                           List<Observation> points,List<Closing> closings,ClanClimb clanClimb) {}

    public enum ClimbReference { PERIOD, WEEK, TWO_WEEKS, THIRTY_DAYS, CLOSING }

    @GetMapping("/timeline")
    public Timeline timeline(@RequestParam(required=false) String tag,
                             @RequestParam(defaultValue="7") int days,
                             @RequestParam(defaultValue="PERIOD") ClimbReference climbReference,
                             @RequestParam(defaultValue="false") boolean sinceClosing,
                             @RequestParam(required=false) LocalDate from,@RequestParam(required=false) LocalDate to) {
        Instant now = clock.instant();
        if (!List.of(1,7,14,30,90).contains(days))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Período inválido");
        LocalDate today = now.atZone(LadderService.ZONE).toLocalDate();
        LocalDate last = to == null ? today : to;
        LocalDate first = from == null ? last.minusDays(days-1) : from;
        if (first.isAfter(last) || java.time.temporal.ChronoUnit.DAYS.between(first,last)>366)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Intervalo deve ter até 366 dias");
        Instant start = days==1 && from==null && to==null ? now.minus(Duration.ofDays(1))
                : first.atStartOfDay(LadderService.ZONE).toInstant();
        Instant end = last.equals(today) ? now : last.plusDays(1).atStartOfDay(LadderService.ZONE).toInstant();
        ClanClimb climb = switch (climbReference) {
            case PERIOD -> clanClimb(start, end);
            case WEEK -> recentClimb(today, now, 7);
            case TWO_WEEKS -> recentClimb(today, now, 14);
            case THIRTY_DAYS -> recentClimb(today, now, 30);
            case CLOSING -> climbSinceClosing(today, now);
        };
        if (sinceClosing) {
            if (climbReference != ClimbReference.CLOSING || from != null || to != null)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Período de fechamento inválido");
            start = climb.firstAt() != null ? climb.firstAt()
                    : today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).atStartOfDay(LadderService.ZONE).toInstant();
        }
        var members = sql.query("""
            select p.player_tag,p.name,coalesce(p.active and c.tag=?,false) active from player p
            left join clan c on c.id=p.clan_id
            where exists(select 1 from clan_membership_history h join clan hc on hc.id=h.clan_id
                where h.player_id=p.id and hc.tag=? and h.source='DIRECT_API')
               or exists(select 1 from ladder_snapshot s where s.player_tag=p.player_tag and s.clan_tag=? and s.kind<>'DIAGNOSTIC')
            order by active desc,lower(p.name),p.player_tag
            """,(r,n)->new LadderDtos.Member(r.getString(1),r.getString(2),r.getBoolean(3)),api.clanTag(),api.clanTag(),api.clanTag());
        String selected = tag==null && !members.isEmpty() ? members.getFirst().tag() : tag;
        var begin = LadderRepository.ts(start);
        var until = LadderRepository.ts(end);
        var points = sql.query("""
            select captured_at,trophies,string_agg(distinct origin,' + ' order by origin) from (
                select h.captured_at,h.trophies,'Elenco' as origin from clan_membership_history h
                join player p on p.id=h.player_id join clan c on c.id=h.clan_id
                where c.tag=? and p.player_tag=? and h.source='DIRECT_API' and h.trophies>=0
                  and h.captured_at>=? and h.captured_at<?
                union all
                select captured_at,trophies,'Perfil diário' from ladder_snapshot
                where clan_tag=? and player_tag=? and kind<>'DIAGNOSTIC' and captured_at>=? and captured_at<?
            ) readings group by captured_at,trophies order by captured_at,trophies
            """,(r,n)->new Observation(r.getTimestamp(1).toInstant(),r.getInt(2),r.getString(3)),
                api.clanTag(),selected,begin,until,api.clanTag(),selected,begin,until);
        var closings=sql.query("""
            select s.player_tag,s.week,s.trophies,c.record_source,c.record_era,s.captured_at
            from legendary_snapshot s join legendary_cycle c using(clan_tag,week)
            where s.clan_tag=? and s.player_tag=? and s.captured_at>=? and s.captured_at<? order by s.captured_at
            """,(r,n)->new Closing(r.getString(1),r.getObject(2,LocalDate.class),r.getInt(3),r.getString(4),r.getString(5),r.getTimestamp(6).toInstant()),
                api.clanTag(),selected,begin,until);
        return new Timeline(start,end,selected,members,points,closings,climb);
    }
    private ClanClimb recentClimb(LocalDate today, Instant now, int days) {
        Instant start = today.minusDays(days - 1).atStartOfDay(LadderService.ZONE).toInstant();
        return clanClimb(start, now);
    }

    private ClanClimb clanClimb(Instant start, Instant end) {
        return sql.query("""
            with collections as (
                select distinct h.run_id, h.captured_at
                from clan_membership_history h join clan c on c.id=h.clan_id
                join collection_run r on r.id=h.run_id and r.status='SUCCESS'
                where c.tag=? and h.source='DIRECT_API' and h.captured_at>=? and h.captured_at<?
            ), first_run as (
                select * from collections order by captured_at,run_id limit 1
            ), last_run as (
                select * from collections order by captured_at desc,run_id desc limit 1
            ), members as (
                select a.run_id as first_id,b.run_id as last_id,p.player_tag,b.name,
                       a.trophies as first_trophies,b.trophies as last_trophies
                from first_run f join clan_membership_history a on a.run_id=f.run_id
                join clan_membership_history b on b.player_id=a.player_id and b.clan_id=a.clan_id
                join last_run l on l.run_id=b.run_id and l.captured_at>f.captured_at
                join player p on p.id=a.player_id
                where a.source='DIRECT_API' and b.source='DIRECT_API'
                  and a.trophies>=0 and b.trophies>=0
            )
            select f.captured_at,l.captured_at,m.player_tag,m.name,m.first_trophies,m.last_trophies
            from first_run f cross join last_run l left join members m
              on m.first_id=f.run_id and m.last_id=l.run_id
            order by (m.last_trophies - m.first_trophies) desc, m.name,m.player_tag
            """, this::readClimb, api.clanTag(), LadderRepository.ts(start), LadderRepository.ts(end));
    }

    private ClanClimb climbSinceClosing(LocalDate today, Instant now) {
        LocalDate week = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        return sql.query("""
            with baseline as (
                select s.player_tag, s.trophies, s.captured_at
                from legendary_snapshot s join legendary_cycle c using (clan_tag, week)
                where s.clan_tag=? and s.week=? and c.record_source='WEEKLY_CLOSING'
                  and s.captured_at<c.closes_at and s.trophies is not null
            ), latest as (
                select h.run_id, h.captured_at from clan_membership_history h
                join clan c on c.id=h.clan_id join collection_run r on r.id=h.run_id
                where c.tag=? and r.status='SUCCESS' and h.source='DIRECT_API'
                  and h.captured_at>=? and h.captured_at<?
                order by h.captured_at desc, h.run_id desc limit 1
            ), members as (
                select b.player_tag, h.name, b.trophies as initial, h.trophies as current
                from latest l join clan_membership_history h on h.run_id=l.run_id
                join player p on p.id=h.player_id join baseline b on b.player_tag=p.player_tag
                where h.source='DIRECT_API' and h.trophies>=0
            )
            select (select max(captured_at) from baseline), (select captured_at from latest),
                   m.player_tag, m.name, m.initial, m.current
            from (values (1)) anchor(n) left join members m on true
            order by (m.current-m.initial) desc, m.name, m.player_tag
            """, this::readClimb, api.clanTag(), week, api.clanTag(),
                LadderRepository.ts(week.atStartOfDay(LadderService.ZONE).toInstant()), LadderRepository.ts(now));
    }

    private ClanClimb readClimb(ResultSet rs) throws SQLException {
        if (!rs.next()) return new ClanClimb(null,null,0,List.of(),List.of());
        var first = rs.getTimestamp(1);
        var last = rs.getTimestamp(2);
        var members = new ArrayList<Climber>();
        do {
            if (rs.getString(3) != null) members.add(new Climber(rs.getString(3),rs.getString(4),
                    rs.getInt(5),rs.getInt(6)));
        } while (rs.next());
        int best = members.stream().mapToInt(Climber::gain).max().orElse(0);
        var leaders = members.stream().filter(m -> best > 0 && m.gain() == best).toList();
        return new ClanClimb(first == null ? null : first.toInstant(), last == null ? null : last.toInstant(),
                members.size(),leaders,members);
    }
    @GetMapping public History history(@RequestParam(required=false) LocalDate from,@RequestParam(required=false) LocalDate to) {
        if(to==null) to=clock.instant().atZone(LadderService.ZONE).toLocalDate();
        if(from==null) from=to.minusDays(90);
        if(from.isAfter(to) || java.time.temporal.ChronoUnit.DAYS.between(from,to)>366) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Intervalo deve ter até 366 dias");
        final var start=from;
        var daily=repository.history(api.clanTag(),to).stream().filter(s->!s.date().isBefore(start)).toList();
        var closings=sql.query("""
            select s.player_tag,s.week,s.trophies,c.record_source,c.record_era,s.captured_at
            from legendary_snapshot s join legendary_cycle c using(clan_tag,week)
            where s.clan_tag=? and s.week between ? and ? and s.captured_at is not null order by s.week,s.player_tag
            """,(r,n)->new Closing(r.getString(1),r.getObject(2,LocalDate.class),r.getInt(3),r.getString(4),r.getString(5),r.getTimestamp(6).toInstant()),api.clanTag(),from,to);
        return new History(from,to,repository.members(api.clanTag()),daily,closings);
    }
}
