package com.frotafantasma.analytics.legendary;

import com.frotafantasma.analytics.config.ClashRoyaleProperties;
import com.frotafantasma.analytics.service.CollectionCoordinator;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import static com.frotafantasma.analytics.recommendation.AutomaticAwardsService.ZONE;

@Service
public class LegendaryRosterCapture {
    public record Receipt(LocalDate week, boolean windowOpen, Instant capturedAt, int members, boolean valid) {}
    private final LegendaryRepository repository;
    private final CollectionCoordinator collections;
    private final LegendaryProperties settings;
    private final ClashRoyaleProperties api;
    private final Clock clock;

    public LegendaryRosterCapture(LegendaryRepository repository, CollectionCoordinator collections,
                                  LegendaryProperties settings, ClashRoyaleProperties api, Clock clock) {
        this.repository = repository;
        this.collections = collections;
        this.settings = settings;
        this.api = api;
        this.clock = clock;
    }

    public Receipt status() {
        LocalDate week = clock.instant().atZone(ZONE).toLocalDate().with(TemporalAdjusters.nextOrSame(DayOfWeek.MONDAY));
        return status(week);
    }

    private Receipt status(LocalDate week) {
        Instant cutoff = week.atStartOfDay(ZONE).toInstant();
        var roster = repository.lastRoster(api.clanTag(), cutoff, true, settings.trophyLimit());
        Instant now = clock.instant();
        boolean open = !now.isBefore(cutoff.minus(Duration.ofHours(2))) && now.isBefore(cutoff);
        return roster == null ? new Receipt(week,open,null,0,false)
                : new Receipt(week,open,roster.capturedAt(),roster.members(),roster.complete());
    }

    public Receipt capture() {
        if (!settings.enabled() || settings.recordSource() != LegendaryProperties.Source.WEEKLY_CLOSING)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Captura semanal de elenco desativada.");
        Receipt before = status();
        if (!before.windowOpen())
            throw new ResponseStatusException(HttpStatus.CONFLICT,"A janela de domingo vai das 22h até a meia-noite de São Paulo.");
        if (before.valid()) return before;

        String key = api.clanTag() + ":legendary-roster:" + before.week() + ":" + before.capturedAt();
        var run = collections.collectMembersIfMissing(key, () -> status(before.week()).valid());
        Receipt after = status(before.week());
        if (after.valid()) return after;
        if ("SUCCESS".equals(run.status())) {
            Instant actual = repository.memberCaptureTime(run.id());
            return new Receipt(before.week(),after.windowOpen(),actual,run.recordCount(),false);
        }
        if ("FAILED".equals(run.status()))
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"Falha na coleta do elenco: " + run.errorCode());
        throw new ResponseStatusException(HttpStatus.CONFLICT,"Outra coleta já foi iniciada. Confira o registro em instantes.");
    }
}
