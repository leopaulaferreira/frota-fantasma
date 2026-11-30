package com.frotafantasma.analytics.ladder;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
@Component
@ConditionalOnProperty(name={"collection.enabled","ladder.enabled"},havingValue="true",matchIfMissing=true)
public class LadderScheduler {
    private final LadderService service;
    public LadderScheduler(LadderService service) { this.service=service; }
    @Scheduled(cron="0 0 6 * * *",zone="America/Sao_Paulo")
    public void daily() { retry(); }
    @Scheduled(fixedDelayString="${ladder.retry-interval:PT15M}",initialDelayString="${collection.initial-delay:PT10S}")
    public void retry() {
        try { service.collect(); }
        catch(RuntimeException e) { org.slf4j.LoggerFactory.getLogger(getClass()).warn("Daily Ladder collection pending ({})",e.getClass().getSimpleName()); }
    }
}
