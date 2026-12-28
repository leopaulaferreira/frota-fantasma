package com.frotafantasma.analytics.scheduler;

import com.frotafantasma.analytics.recommendation.ImmortalSeasonService;
import com.fasterxml.jackson.core.JsonProcessingException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name={"collection.enabled","awards.automatic.enabled"}, havingValue="true", matchIfMissing=true)
public class ImmortalSeasonScheduler {
    private final ImmortalSeasonService seasons;
    public ImmortalSeasonScheduler(ImmortalSeasonService seasons) { this.seasons=seasons; }

    @Scheduled(fixedDelayString="${awards.automatic.retry-interval:PT15M}", initialDelayString="${collection.initial-delay:PT10S}")
    public void retry() throws JsonProcessingException { seasons.publishPending(); }
}
