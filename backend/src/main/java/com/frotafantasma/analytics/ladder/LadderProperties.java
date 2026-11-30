package com.frotafantasma.analytics.ladder;

import java.time.Duration;
import jakarta.validation.constraints.*;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties("ladder")
public record LadderProperties(@DefaultValue("true") boolean enabled,
        @DefaultValue("PT15M") Duration closingTolerance,
        @DefaultValue("trophy-road-weekly-v2") @Pattern(regexp="[a-zA-Z0-9._-]{1,100}") String recordEra,
        @DefaultValue("14000") @Min(1) int trophyLimit) {
    @AssertTrue(message="Tolerância do fechamento deve ficar entre 1 segundo e 15 minutos")
    public boolean isValidTolerance() { return closingTolerance!=null && closingTolerance.compareTo(Duration.ofSeconds(1))>=0 && closingTolerance.compareTo(Duration.ofMinutes(15))<=0; }
}
