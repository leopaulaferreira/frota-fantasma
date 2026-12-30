package com.frotafantasma.analytics.recommendation;

import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/immortal-season")
public class ImmortalSeasonController {
    private final ImmortalSeasonService seasons;
    public ImmortalSeasonController(ImmortalSeasonService seasons) { this.seasons=seasons; }

    @GetMapping
    public ImmortalSeasonService.Overview overview(@RequestParam(required=false) Integer season,
                                                  @RequestParam(required=false) Integer section) {
        return seasons.overview(season, section);
    }
}
