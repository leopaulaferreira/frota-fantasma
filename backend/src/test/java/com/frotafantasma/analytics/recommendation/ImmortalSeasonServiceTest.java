package com.frotafantasma.analytics.recommendation;

import static org.assertj.core.api.Assertions.assertThat;
import java.util.List;
import org.junit.jupiter.api.Test;
import com.frotafantasma.analytics.recommendation.ImmortalSeasonService.Member;

class ImmortalSeasonServiceTest {
    @Test void doacoesDesempatamOsPontosAntesDaTag() {
        var a=new Member("#A","A",4,64,2400,300L,4);
        var b=new Member("#B","B",4,64,2400,450L,4);
        var c=new Member("#C","C",4,64,2500,200L,4);
        var d=new Member("#D","D",3,62,3000,900L,4);
        var ranked=List.of(a,b,c,d).stream().sorted(ImmortalSeasonService.ORDER).toList();
        assertThat(ranked).containsExactly(c,b,a,d);
        assertThat(ImmortalSeasonService.missingTiebreak(ranked,4)).isFalse();
        var unknown=new Member("#X","X",4,64,2400,null,0);
        assertThat(ImmortalSeasonService.missingTiebreak(List.of(c,b,a,unknown),4)).isTrue();
    }
}
