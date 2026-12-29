package com.frotafantasma.analytics.recommendation;

import static com.frotafantasma.analytics.recommendation.RecommendationDtos.*;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class RecommendationRepository {
    private final JdbcTemplate sql;
    private final ObjectMapper json;
    public RecommendationRepository(JdbcTemplate sql, ObjectMapper json) { this.sql = sql; this.json = json; }
    public void lock(String clan) {
        sql.query("select pg_advisory_xact_lock(hashtextextended(?,0))", r -> { }, "frota:recommendations:" + clan);
    }
    private JsonNode tree(String raw) {
        try { return json.readTree(raw); } catch (JsonProcessingException e) { throw new IllegalStateException("Invalid persisted recommendation", e); }
    }
    public String encode(Object value) {
        try { return json.writeValueAsString(value); } catch (JsonProcessingException e) { throw new IllegalStateException("Cannot serialize recommendation", e); }
    }
    private RuleVersion rule(java.sql.ResultSet r, int n) throws java.sql.SQLException {
        return new RuleVersion(r.getObject("id", UUID.class), r.getInt("revision"), r.getTimestamp("created_at").toInstant(),
                r.getString("reason"), json.convertValue(tree(r.getString("settings")), Settings.class));
    }
    public Optional<RuleVersion> active(String clan) {
        return sql.query("select v.* from recommendation_rule_version v join recommendation_rule_state s on s.active_version=v.id where s.clan_tag=?", this::rule, clan).stream().findFirst();
    }
    public List<RuleVersion> rules(String clan, int page, int size) {
        return sql.query("select * from recommendation_rule_version where clan_tag=? order by revision desc limit ? offset ?", this::rule, clan, size, (long)page*size);
    }
    public long countRules(String clan) { return sql.queryForObject("select count(*) from recommendation_rule_version where clan_tag=?", Long.class, clan); }
    public void insertRule(String clan, RuleVersion rule) {
        sql.update("insert into recommendation_rule_version values (?,?,?,?,?,?::jsonb)", rule.id(), clan, rule.revision(), Timestamp.from(rule.createdAt()), rule.reason(), encode(rule.settings()));
        sql.update("insert into recommendation_rule_state values (?,?) on conflict(clan_tag) do update set active_version=excluded.active_version", clan, rule.id());
    }
    private Evaluation evaluation(java.sql.ResultSet r, int n) throws java.sql.SQLException {
        return new Evaluation(r.getObject("id", UUID.class), r.getObject("week", LocalDate.class), r.getTimestamp("created_at").toInstant(),
                r.getTimestamp("analysis_cutoff").toInstant(), r.getObject("rule_version_id", UUID.class), r.getString("formula_version"), tree(r.getString("report")));
    }
    public Optional<Evaluation> evaluation(String clan, UUID id) {
        return sql.query("select * from recommendation_evaluation where clan_tag=? and id=?", this::evaluation, clan, id).stream().findFirst();
    }
    public Optional<Evaluation> byKey(String clan, String key) {
        return sql.query("select * from recommendation_evaluation where clan_tag=? and idempotency_key=?", this::evaluation, clan, key).stream().findFirst();
    }
    public List<EvaluationSummary> evaluations(String clan, int page, int size) {
        return sql.query("select id,week,created_at,rule_version_id,formula_version from recommendation_evaluation where clan_tag=? order by created_at desc,id desc limit ? offset ?",
                (r,n) -> new EvaluationSummary(r.getObject(1,UUID.class),r.getObject(2,LocalDate.class),r.getTimestamp(3).toInstant(),r.getObject(4,UUID.class),r.getString(5)), clan,size,(long)page*size);
    }
    public long countEvaluations(String clan) { return sql.queryForObject("select count(*) from recommendation_evaluation where clan_tag=?", Long.class, clan); }
    public void insertEvaluation(String clan, String key, Evaluation e) {
        sql.update("insert into recommendation_evaluation values (?,?,?,?,?,?,?,?,?::jsonb)", e.id(),clan,e.week(),Timestamp.from(e.createdAt()),Timestamp.from(e.analysisCutoff()),e.ruleVersionId(),e.formulaVersion(),key,encode(e.report()));
    }
    public void insertStatus(UUID evaluation, String tag, String status, String color, Object evidence) {
        sql.update("insert into member_status values (?,?,?,?,?::jsonb)",evaluation,tag,status,color,encode(evidence));
    }
    public List<Alert> alerts(String clan, Instant from, Instant to) {
        return sql.query("""
                select e.id,m.player_tag,m.status,e.analysis_cutoff from member_status m join recommendation_evaluation e on e.id=m.evaluation_id
                where e.clan_tag=? and e.analysis_cutoff>=? and e.analysis_cutoff<=? and m.status in ('OBSERVAR','REVISAR')
                order by e.analysis_cutoff desc,e.id,m.player_tag
                """, (r,n) -> new Alert(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getTimestamp(4).toInstant()),clan,Timestamp.from(from),Timestamp.from(to));
    }
    public List<MemberStatus> statuses(String clan, String tag, int page, int size) {
        return sql.query("""
                select e.id,e.week,e.created_at,e.analysis_cutoff,m.player_tag,m.status,m.color,m.evidence
                from member_status m join recommendation_evaluation e on e.id=m.evaluation_id
                where e.clan_tag=? and m.player_tag=? order by e.created_at desc,e.id desc limit ? offset ?
                """,(r,n)->new MemberStatus(r.getObject(1,UUID.class),r.getObject(2,LocalDate.class),r.getTimestamp(3).toInstant(),r.getTimestamp(4).toInstant(),r.getString(5),r.getString(6),r.getString(7),tree(r.getString(8))),clan,tag,size,(long)page*size);
    }
    public long countStatuses(String clan, String tag) {
        return sql.queryForObject("select count(*) from member_status m join recommendation_evaluation e on e.id=m.evaluation_id where e.clan_tag=? and m.player_tag=?",Long.class,clan,tag);
    }
    public List<LocalDate> publishedAwardWeeks(String clan) {
        return sql.queryForList("select week from weekly_award_batch where clan_tag=? order by week desc", LocalDate.class, clan);
    }
    public Optional<AwardBatch> awards(String clan, LocalDate week) {
        var batches = sql.query("select evaluation_id,finalized_at,timezone from weekly_award_batch where clan_tag=? and week=?",
                (r,n)->new AwardBatch(week,r.getObject(1,UUID.class),r.getTimestamp(2).toInstant(),r.getString(3),List.of()),clan,week);
        if (batches.isEmpty()) return Optional.empty();
        var b=batches.getFirst();
        var awards=sql.query("select title,player_tag,evidence from effective_weekly_award where clan_tag=? and week=? order by title",
                (r,n)->new FinalAward(r.getString(1),r.getString(2),tree(r.getString(3))),clan,week);
        return Optional.of(new AwardBatch(week,b.evaluationId(),b.finalizedAt(),b.timezone(),awards));
    }
    private static final String TRADITIONAL_AWARDS = """
            select a.week,b.evaluation_id,b.finalized_at,a.title,a.player_tag,a.evidence
            from effective_weekly_award a join weekly_award_batch b on b.clan_tag=a.clan_tag and b.week=a.week
            """;

    private static final String SEASON_AWARDS = """
            select week,null::uuid as evaluation_id,finalized_at,'ALMA_IMORTAL' as title,winner_tag as player_tag,result as evidence
            from immortal_season_award where clan_tag=?
            """;

    private ReceivedAward receivedAward(java.sql.ResultSet r, int row) throws java.sql.SQLException {
        return new ReceivedAward(r.getObject("week", LocalDate.class), r.getObject("evaluation_id", UUID.class),
                r.getTimestamp("finalized_at").toInstant(), r.getString("title"), r.getString("player_tag"),
                tree(r.getString("evidence")));
    }

    public List<AwardRecipient> awardRecipients(String clan) {
        return sql.query("""
                select tags.tag, coalesce(p.name, tags.tag) as name from (
                    select player_tag as tag from effective_weekly_award where clan_tag=?
                    union select winner_tag from immortal_season_award where clan_tag=?
                    union select winner_tag from legendary_cycle where clan_tag=? and finalized_at is not null and winner_tag is not null
                ) tags left join player p on p.player_tag=tags.tag
                order by lower(coalesce(p.name,tags.tag)), tags.tag
                """, (r,n) -> new AwardRecipient(r.getString("tag"), r.getString("name")), clan, clan, clan);
    }

    public Page<ReceivedAward> awardHistory(String clan, int page, int size, String title, String tag) {
        String source = " from (" + TRADITIONAL_AWARDS + """
                where a.clan_tag=?
                union all
                select c.week, null, c.finalized_at, 'FANTASMA_LENDARIO', c.winner_tag,
                       jsonb_build_object('official', c.official, 'status', c.status, 'winner', winner.member,
                           'baseline', c.status='COMPLETE' and c.winner_tag is null
                               and jsonb_array_length(c.result->'candidates')>0 and not exists (
                                   select 1 from jsonb_array_elements(c.result->'candidates') m
                                   where m->>'previousRecord' is not null))
                from legendary_cycle c
                left join lateral jsonb_array_elements(c.result->'candidates') winner(member)
                    on winner.member->>'tag'=c.winner_tag
                where c.clan_tag=? and c.finalized_at is not null
                union all
                """ + SEASON_AWARDS + ") history where true";
        List<Object> args = new ArrayList<>(List.of(clan, clan, clan));
        if (title != null && !title.isBlank()) {
            source += " and title=?";
            args.add(title);
        }
        if (tag != null && !tag.isBlank()) {
            source += " and player_tag=?";
            args.add(tag);
        }
        long total = sql.queryForObject("select count(*)" + source, Long.class, args.toArray());
        args.add(size);
        args.add((long)page * size);
        var items = sql.query("select *" + source + " order by week desc, title, player_tag limit ? offset ?",
                this::receivedAward, args.toArray());
        return new Page<>(items, page, size, total);
    }

    public Page<ReceivedAward> receivedAwards(String clan, String tag, int page, int size) {
        String source=" from ("+TRADITIONAL_AWARDS+" where a.clan_tag=? union all "+SEASON_AWARDS+") titles";
        if (tag!=null) source+=" where player_tag=?";
        var args=new ArrayList<Object>(List.of(clan,clan));
        if (tag!=null) args.add(tag);
        long total=sql.queryForObject("select count(*)"+source,Long.class,args.toArray());
        args.add(size); args.add((long)page*size);
        var items=sql.query("select *"+source+" order by week desc,title,finalized_at desc limit ? offset ?",
                this::receivedAward,args.toArray());
        return new Page<>(items,page,size,total);
    }
    public void insertAwards(String clan, AwardBatch batch) {
        sql.update("insert into weekly_award_batch values (?,?,?,?,?)",clan,batch.week(),batch.evaluationId(),Timestamp.from(batch.finalizedAt()),batch.timezone());
        for (var award:batch.awards()) sql.update("insert into weekly_award values (?,?,?,?,?::jsonb)",clan,batch.week(),award.title(),award.playerTag(),encode(award.evidence()));
    }
}
