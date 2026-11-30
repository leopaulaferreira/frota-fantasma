package com.frotafantasma.analytics.ladder;

import static com.frotafantasma.analytics.ladder.LadderDtos.*;
import com.frotafantasma.analytics.client.*;
import com.frotafantasma.analytics.config.*;
import java.time.*;
import javax.sql.DataSource;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;

@Service
@EnableConfigurationProperties(LadderProperties.class)
public class LadderService {
    public static final ZoneId ZONE=ZoneId.of("America/Sao_Paulo");
    private final LadderRepository repository;
    private final LadderProperties settings;
    private final CollectionProperties collection;
    private final ClashRoyaleProperties api;
    private final ClashRoyaleClient client;
    private final Clock clock;
    private final DataSource database;
    private final TransactionTemplate transaction;
    public LadderService(LadderRepository repository,LadderProperties settings,CollectionProperties collection,
                         ClashRoyaleProperties api,ClashRoyaleClient client,Clock clock,DataSource database,
                         PlatformTransactionManager transactions) {
        this.repository=repository;this.settings=settings;this.collection=collection;this.api=api;
        this.client=client;this.clock=clock;this.database=database;this.transaction=new TransactionTemplate(transactions);
    }
    public void collect() {
        if(!settings.enabled() || !collection.enabled()) return;
        // Session-scoped lock, without a transaction spanning HTTP calls.
        try(var connection=database.getConnection();var lock=connection.prepareStatement("select pg_try_advisory_lock(hashtextextended(?,0))")) {
            lock.setString(1,"frota:daily-ladder:"+api.clanTag());
            try(var result=lock.executeQuery()) { if(!result.next() || !result.getBoolean(1)) return; }
            try { collectLocked(); }
            finally { try(var unlock=connection.prepareStatement("select pg_advisory_unlock(hashtextextended(?,0))")) {
                unlock.setString(1,"frota:daily-ladder:"+api.clanTag());unlock.execute();
            } }
        } catch(java.sql.SQLException e) { throw new IllegalStateException("Falha no bloqueio da coleta diária",e); }
    }
    private void collectLocked() {
        Instant now=clock.instant();LocalDate today=now.atZone(ZONE).toLocalDate();
        Instant planned=today.atTime(6,0).atZone(ZONE).toInstant();
        boolean initial=repository.start(api.clanTag())==null;
        repository.initialize(api.clanTag(),now,today);
        repository.missedDays(api.clanTag(),today,now);
        Run run=repository.daily(api.clanTag(),today);
        if(run==null) {
            if(!initial && now.isBefore(planned)) return;
            var id=repository.create(api.clanTag(),today,initial?"INITIAL":"SCHEDULED",initial?now:planned,now);
            run=repository.run(id);
        }
        if("SUCCESS".equals(run.status())) return;
        final var id=run.id();repository.attempt(id);
        if(!run.rosterLoaded()) {
            try {
                var targets=client.getAllMembers(collection.maxPages()).stream().map(m->new Target(m.tag(),m.name(),m.role())).toList();
                if(targets.isEmpty() || targets.stream().anyMatch(t->t.tag()==null || !t.tag().matches("#[A-Z0-9]{3,31}") || t.name()==null)
                        || targets.stream().map(Target::tag).distinct().count()!=targets.size()) {
                    repository.fail(id,null,clock.instant(),"INVALID_ROSTER");repository.finish(id,clock.instant());return;
                }
                transaction.executeWithoutResult(tx->repository.targets(id,targets));
            } catch(ClashRoyaleException e) { repository.fail(id,null,clock.instant(),e.code());repository.finish(id,clock.instant());return; }
        }
        for(var target:repository.missing(id)) {
            if(!clock.instant().atZone(ZONE).toLocalDate().equals(today)) break;
            try {
                var profile=client.getPlayer(target.tag());Instant at=clock.instant();
                if(!at.atZone(ZONE).toLocalDate().equals(today)) break;
                if(!target.tag().equals(profile.tag()) || profile.name()==null || profile.trophies()==null || profile.trophies()<0 || profile.trophies()>settings.trophyLimit()) {
                    repository.fail(id,target.tag(),at,"INVALID_TROPHY_PROFILE");continue;
                }
                // Daily observations never qualify as weekly award evidence. The existing weekly collector owns that boundary.
                repository.save(api.clanTag(),run,target,profile,at,false,
                        at.isAfter(run.scheduledAt().plus(settings.closingTolerance())),settings.recordEra());
            } catch(ClashRoyaleException e) {
                repository.fail(id,target.tag(),clock.instant(),e.code());
                if("UPSTREAM_RATE_LIMITED".equals(e.code())) break;
            }
        }
        repository.finish(id,clock.instant());
    }
    public Monitoring monitoring(int page) {
        var today=clock.instant().atZone(ZONE).toLocalDate();var run=repository.daily(api.clanTag(),today);
        Instant next=today.atTime(6,0).atZone(ZONE).toInstant();if(!next.isAfter(clock.instant())) next=next.plus(Duration.ofDays(1));
        return new Monitoring(settings.enabled()&&collection.enabled(),next,repository.start(api.clanTag()),repository.runs(api.clanTag(),page),
                repository.count(api.clanTag()),page,repository.failures(api.clanTag(),page),run==null?java.util.List.of():repository.missing(run.id()));
    }
}
