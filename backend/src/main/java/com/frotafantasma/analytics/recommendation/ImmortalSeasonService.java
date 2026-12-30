package com.frotafantasma.analytics.recommendation;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.frotafantasma.analytics.analytics.DonationCalculator;
import com.frotafantasma.analytics.config.ClashRoyaleProperties;
import com.frotafantasma.analytics.repository.MembershipHistoryRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;

@Service
public class ImmortalSeasonService {
    private final JdbcTemplate db;
    private final ClashRoyaleProperties config;
    private final RecommendationRulesService rules;
    private final MembershipHistoryRepository snapshots;
    private final ObjectMapper json;
    private static final ZoneId ZONE = AutomaticAwardsService.ZONE;

    public ImmortalSeasonService(JdbcTemplate db, ClashRoyaleProperties config, RecommendationRulesService rules,
                                 MembershipHistoryRepository snapshots, ObjectMapper json) {
        this.db=db; this.config=config; this.rules=rules; this.snapshots=snapshots; this.json=json;
    }
    record Closing(long clan, long war, int season, int section, Instant published, boolean last) {}
    record Score(long id, String tag, String name, int complete, int positive, int decks, long points) {}
    public record Member(String tag, String name, int complete, int decks, double average,
                         Long donations, int donationWeeks) {}
    public record Standing(int season, int section, int wars, Instant published, String status, List<Member> ranking) {}

    // A late collector still uses the game's publication timestamp. Rollover is evidence only
    // if the first official war of the next season immediately follows this section.
    private static final String CLOSINGS = """
            select w.clan_id,w.id,w.season_id,w.section_index,w.published_at,
                (exists (select 1 from river_race_snapshot s where s.clan_id=w.clan_id
                    and s.section_index=w.section_index and lower(s.period_type)='colosseum'
                    and s.captured_at between w.published_at-interval '6 days' and w.published_at)
                 or exists (select 1 from war n where n.clan_id=w.clan_id and n.source='DIRECT_API'
                    and n.season_id=w.season_id+1 and n.section_index=0
                    and n.published_at between w.published_at+interval '6 days' and w.published_at+interval '8 days'))
            from war w join clan c on c.id=w.clan_id
            where c.tag=? and w.source='DIRECT_API'
            """;
    private List<Closing> closings(String condition, Object... extra) {
        var args=new ArrayList<Object>(); args.add(config.clanTag()); Collections.addAll(args,extra);
        return db.query(CLOSINGS+condition+" order by w.published_at desc,w.id desc",
                (r,n)->new Closing(r.getLong(1),r.getLong(2),r.getInt(3),r.getInt(4),r.getTimestamp(5).toInstant(),r.getBoolean(6)),args.toArray());
    }

    public record Overview(Integer currentSeason, List<Integer> publishedSeasons, List<Integer> sections, Standing selected) {}

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Overview overview(Integer season, Integer section) {
        String clan = config.clanTag();
        var current = db.queryForObject("""
                select max(w.season_id) from war w join clan c on c.id=w.clan_id where c.tag=? and w.source='DIRECT_API'
                """, Integer.class, clan);
        var published = db.queryForList("select season_id from immortal_season_award where clan_tag=? order by season_id desc",
                Integer.class, clan);
        var selected = season == null ? current : season;
        var frozen = published.contains(selected)
                ? db.queryForObject("select result from immortal_season_award where clan_tag=? and season_id=?",
                        (r,n) -> decode(r.getString(1)), clan, selected)
                : null;
        if (selected == null || !selected.equals(current)) {
            return new Overview(current, published, List.of(), frozen);
        }
        var weeks=closings(" and w.season_id=?", selected);
        var sections=weeks.stream().map(Closing::section).toList();
        if (frozen != null && (section == null || section == frozen.section())) {
            return new Overview(current, published, sections, frozen);
        }
        var end=weeks.stream().filter(w -> section==null || w.section()==section).findFirst().orElse(null);
        if (end==null) return new Overview(current, published, sections, null);
        var result=standing(end);
        if (end.equals(weeks.getFirst()) && result.status().equals("PARTIAL") && colosseumInProgress(end)) {
            result=new Standing(result.season(),result.section(),result.wars(),result.published(),
                    "AWAITING_COLOSSEUM_RESULT",result.ranking());
        }
        return new Overview(current, published, sections, result);
    }

    @Transactional(isolation=Isolation.REPEATABLE_READ)
    public void publishPending() throws JsonProcessingException {
        var pending=closings("""
                 and w.published_at >= (select enabled_at from immortal_rollout)
                 and not exists(select 1 from immortal_season_award a where a.clan_tag=c.tag and a.season_id=w.season_id)
                """);
        for (var end:pending) {
            if (!end.last()) continue;
            var result=standing(end);
            if (!result.status().equals("READY")) continue;
            var published=new Standing(result.season(),result.section(),result.wars(),result.published(),"FINAL",result.ranking());
            db.update("""
                insert into immortal_season_award(clan_tag,season_id,war_id,week,winner_tag,result)
                values(?,?,?,?,?,?::jsonb) on conflict(clan_tag,season_id) do nothing
                """,config.clanTag(),end.season(),end.war(),DonationCalculator.week(end.published(),ZONE),
                    result.ranking().getFirst().tag(),json.writeValueAsString(published));
        }
    }

    private boolean colosseumInProgress(Closing latest) {
        return Boolean.TRUE.equals(db.queryForObject("""
                select exists(select 1 from river_race_snapshot where clan_id=? and section_index=?
                    and lower(period_type)='colosseum' and captured_at>=? and captured_at<?::timestamptz+interval '8 days')
                """,Boolean.class,latest.clan(),latest.section()+1,Timestamp.from(latest.published()),Timestamp.from(latest.published())));
    }

    private Standing decode(String value) {
        try { return json.readValue(value,Standing.class); }
        catch (JsonProcessingException ex) { throw new IllegalStateException("Resultado de temporada inválido",ex); }
    }

    private Standing standing(Closing end) {
        int expected=end.section()+1;
        var until=Timestamp.from(end.published());
        var week=DonationCalculator.week(end.published(),ZONE);
        var start=week.minusWeeks(expected);
        var policy=rules.current().settings();
        int minimum=policy.analytics().immortalMinimumWars();
        int wars=db.queryForObject("select count(*) from war where clan_id=? and season_id=? and section_index between 0 and ? and source='DIRECT_API'",
                Integer.class,end.clan(),end.season(),end.section());
        var scores=db.query("""
            with roster as (
                select h.run_id from clan_membership_history h join collection_run cr on cr.id=h.run_id
                where h.clan_id=? and h.source='DIRECT_API' and cr.status='SUCCESS'
                and h.captured_at<=? and h.captured_at>=?::timestamptz-interval '7 days'
                order by h.captured_at desc,h.id desc limit 1
            )
            select p.id,p.player_tag,h.name,count(*) filter(where wp.decks_used=16),
                   count(*) filter(where wp.decks_used>0),sum(wp.decks_used),sum(wp.contribution)
            from roster r join clan_membership_history h on h.run_id=r.run_id join player p on p.id=h.player_id
            join war_participant wp on wp.player_id=p.id and wp.source='DIRECT_API'
            join war w on w.id=wp.war_id and w.clan_id=h.clan_id and w.source='DIRECT_API'
            where w.season_id=? and w.section_index between 0 and ?
            group by p.id,p.player_tag,h.name
            having count(*)=? and bool_and(coalesce(wp.contribution>=0 and wp.decks_used between 0 and 16,false))
              and bool_and(wp.contribution>0 or wp.decks_used>0)
            """,(r,n)->new Score(r.getLong(1),r.getString(2),r.getString(3),r.getInt(4),r.getInt(5),r.getInt(6),r.getLong(7)),
                end.clan(),until,until,end.season(),end.section(),expected);
        var readings=snapshots.findByClanIdAndSourceAndCapturedAtBetweenOrderByCapturedAtAscIdAsc(end.clan(),"DIRECT_API",
                start.minusDays(1).atStartOfDay(ZONE).toInstant(),end.published());
        var donations=DonationCalculator.seasonPeaks(readings,ZONE,start,week,end.published());
        var ranking=scores.stream()
                .filter(s -> (policy.immortalAllowPartial()?s.positive():s.complete()) >= (end.last()?minimum:Math.min(wars,minimum)))
                .map(s -> {
                    var d=donations.get(s.id());
                    return new Member(s.tag(),s.name(),s.complete(),s.decks(),(double)s.points()/expected,
                            d==null?null:d.total(),d==null?0:d.weeks());
                }).sorted(ORDER).toList();
        String status=wars!=expected?"MISSING_WARS":!end.last()?"PARTIAL":ranking.isEmpty()?"NO_ELIGIBLE":
                missingTiebreak(ranking,expected)?"MISSING_DONATIONS":"READY";
        return new Standing(end.season(),end.section(),wars,end.published(),status,ranking);
    }
    static final Comparator<Member> WAR_ORDER=Comparator.comparingInt(Member::complete).reversed()
            .thenComparing(Comparator.comparingInt(Member::decks).reversed())
            .thenComparing(Comparator.comparingDouble(Member::average).reversed());
    static final Comparator<Member> ORDER=WAR_ORDER
            .thenComparing(Member::donations,Comparator.nullsLast(Comparator.reverseOrder())).thenComparing(Member::tag);
    static boolean missingTiebreak(List<Member> ranked,int weeks) {
        for (int i=0;i<Math.min(3,ranked.size());i++) {
            var member=ranked.get(i);
            for (var other:ranked) {
                if (!member.tag().equals(other.tag()) && WAR_ORDER.compare(member,other)==0
                        && (member.donationWeeks()<weeks || other.donationWeeks()<weeks)) return true;
            }
        }
        return false;
    }
}
