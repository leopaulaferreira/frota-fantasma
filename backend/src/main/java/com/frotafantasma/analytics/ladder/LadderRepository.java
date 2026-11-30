package com.frotafantasma.analytics.ladder;

import static com.frotafantasma.analytics.ladder.LadderDtos.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class LadderRepository {
    private final JdbcTemplate sql;
    public LadderRepository(JdbcTemplate sql) { this.sql=sql; }
    public static Timestamp ts(Instant at) { return at==null?null:Timestamp.from(at); }
    private static Instant instant(ResultSet r,String key) throws SQLException { var t=r.getTimestamp(key);return t==null?null:t.toInstant(); }
    public Instant start(String clan) { return sql.query("select started_at from ladder_schedule where clan_tag=?",(r,n)->r.getTimestamp(1).toInstant(),clan).stream().findFirst().orElse(null); }
    public void initialize(String clan,Instant at,LocalDate date) { sql.update("insert into ladder_schedule values(?,?,?) on conflict do nothing",clan,ts(at),date); }
    private Run mapRun(ResultSet r,int n) throws SQLException {
        return new Run(r.getObject("id",UUID.class),r.getObject("reference_date",LocalDate.class),r.getString("kind"),instant(r,"scheduled_at"),instant(r,"started_at"),instant(r,"completed_at"),r.getString("status"),r.getBoolean("roster_loaded"),r.getInt("attempts"),r.getInt("expected"),r.getInt("collected"),r.getInt("late"));
    }
    private static final String RUNS="""
        select r.*,(select count(*) from ladder_target t where t.run_id=r.id) expected,
        (select count(*) from ladder_snapshot s where s.run_id=r.id) collected,
        (select count(*) from ladder_snapshot s where s.run_id=r.id and late) late from ladder_run r
        """;
    public List<Run> runs(String clan,int page) { return sql.query(RUNS+" where clan_tag=? order by started_at desc,id desc limit 30 offset ?",this::mapRun,clan,(long)page*30); }
    public long count(String clan) { return sql.queryForObject("select count(*) from ladder_run where clan_tag=?",Long.class,clan); }
    public Run run(UUID id) { return sql.query(RUNS+" where id=?",this::mapRun,id).getFirst(); }
    public Run daily(String clan,LocalDate date) { return sql.query(RUNS+" where clan_tag=? and reference_date=? and kind<>'DIAGNOSTIC'",this::mapRun,clan,date).stream().findFirst().orElse(null); }
    public UUID create(String clan,LocalDate date,String kind,Instant planned,Instant now) {
        UUID id=UUID.randomUUID();sql.update("insert into ladder_run(id,clan_tag,reference_date,kind,scheduled_at,started_at,status) values(?,?,?,?,?,?,'RUNNING')",id,clan,date,kind,ts(planned),ts(now));return id;
    }
    public void missedDays(String clan,LocalDate today,Instant now) {
        sql.update("""
            insert into ladder_run(id,clan_tag,reference_date,kind,scheduled_at,started_at,completed_at,status)
            select gen_random_uuid(),?,d::date,'SCHEDULED',(d::date + time '06:00') at time zone 'America/Sao_Paulo',?,?,'MISSED'
            from ladder_schedule s cross join lateral generate_series(s.first_date::timestamp,(?::date-1)::timestamp,interval '1 day') d
            where s.clan_tag=? on conflict do nothing
            """,clan,ts(now),ts(now),today,clan);
        sql.update("update ladder_run set status='MISSED',completed_at=? where clan_tag=? and reference_date<? and status in ('RUNNING','PARTIAL')",ts(now),clan,today);
    }
    public void targets(UUID run,List<Target> targets) {
        for(var t:targets) {
            sql.update("insert into player(player_tag,name) values(?,?) on conflict(player_tag) do nothing",t.tag(),t.name());
            sql.update("insert into ladder_target values(?,?,?,?) on conflict do nothing",run,t.tag(),t.name(),t.role());
        }
        sql.update("update ladder_run set roster_loaded=true where id=?",run);
    }
    public List<Target> missing(UUID run) { return sql.query("select t.* from ladder_target t where run_id=? and not exists(select 1 from ladder_snapshot s where s.run_id=t.run_id and s.player_tag=t.player_tag) order by player_tag",(r,n)->new Target(r.getString("player_tag"),r.getString("player_name"),r.getString("role")),run); }
    public void attempt(UUID run) { sql.update("update ladder_run set attempts=attempts+1,status='RUNNING',completed_at=null where id=?",run); }
    public void finish(UUID run,Instant now) { var r=run(run);sql.update("update ladder_run set completed_at=?,status=? where id=?",ts(now),r.rosterLoaded()&&r.expected()>0&&r.collected()==r.expected()?"SUCCESS":"PARTIAL",run); }
    public void fail(UUID run,String tag,Instant now,String code) { sql.update("insert into ladder_failure(run_id,player_tag,occurred_at,code) values(?,?,?,?)",run,tag,ts(now),code); }
    public List<Failure> failures(String clan,int page) { return sql.query("select f.* from ladder_failure f join ladder_run r on r.id=f.run_id where r.clan_tag=? order by occurred_at desc,f.id desc limit 100 offset ?",(r,n)->new Failure(instant(r,"occurred_at"),r.getString("player_tag"),r.getString("code"),r.getObject("run_id",UUID.class)),clan,(long)page*100); }
    public void save(String clan,Run run,Target target,com.frotafantasma.analytics.dto.clash.PlayerProfileDto p,Instant at,boolean closing,boolean late,String era) {
        sql.update("""
            insert into ladder_snapshot(run_id,clan_tag,player_tag,player_name,role,profile_clan_tag,trophies,reference_date,scheduled_at,captured_at,kind,weekly_closing,late,record_era)
            values(?,?,?,?,?,?,?,?,?,?,?,?,?,?) on conflict do nothing
            """,run.id(),clan,target.tag(),p.name(),target.role(),p.clan()==null?null:p.clan().tag(),p.trophies(),run.referenceDate(),ts(run.scheduledAt()),ts(at),run.kind(),closing,late,era);
    }
    private Snapshot snapshot(ResultSet r,int n) throws SQLException { return new Snapshot(r.getLong("id"),r.getString("player_tag"),r.getString("player_name"),r.getString("role"),r.getString("profile_clan_tag"),r.getInt("trophies"),r.getObject("reference_date",LocalDate.class),instant(r,"scheduled_at"),instant(r,"captured_at"),r.getString("kind"),r.getBoolean("weekly_closing"),r.getBoolean("late"),r.getString("record_era")); }
    public List<Snapshot> history(String clan,LocalDate to) { return sql.query("select * from ladder_snapshot where clan_tag=? and kind<>'DIAGNOSTIC' and reference_date<=? order by reference_date,player_tag",this::snapshot,clan,to); }
    public List<Snapshot> closing(String clan,LocalDate date,String era) { return sql.query("select * from ladder_snapshot where clan_tag=? and reference_date=? and weekly_closing and record_era=? order by player_tag",this::snapshot,clan,date,era); }
    public Integer weeklyRecord(String clan,String tag,LocalDate to,String era) { return sql.queryForObject("select max(trophies) from ladder_snapshot where clan_tag=? and player_tag=? and reference_date<=? and weekly_closing and record_era=?",Integer.class,clan,tag,to,era); }
    public List<Member> members(String clan) { return sql.query("""
        select distinct on(s.player_tag) s.player_tag,s.player_name,coalesce(p.active and c.tag=?,false) active
        from ladder_snapshot s left join player p on p.player_tag=s.player_tag left join clan c on c.id=p.clan_id
        where s.clan_tag=? and s.kind<>'DIAGNOSTIC' order by s.player_tag,s.reference_date desc
        """,(r,n)->new Member(r.getString(1),r.getString(2),r.getBoolean(3)),clan,clan); }
}
