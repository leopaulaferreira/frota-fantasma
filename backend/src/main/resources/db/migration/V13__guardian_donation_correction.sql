-- Keep the published evaluation and original evidence available for audit.
CREATE TABLE weekly_award_correction (
    clan_tag varchar(32) NOT NULL,
    week date NOT NULL,
    title varchar(30) NOT NULL,
    evidence jsonb NOT NULL,
    reason text NOT NULL,
    PRIMARY KEY (clan_tag, week, title),
    FOREIGN KEY (clan_tag, week, title) REFERENCES weekly_award
);
CREATE TRIGGER immutable_award_correction BEFORE UPDATE OR DELETE ON weekly_award_correction
    FOR EACH ROW EXECUTE FUNCTION reject_recommendation_history_change();

INSERT INTO weekly_award_correction
SELECT a.clan_tag, a.week, a.title,
    jsonb_set(a.evidence, '{result}', (a.evidence->'result') || jsonb_build_object(
        'value', 586,
        'period', jsonb_build_object('from','2026-11-30T00:20:01.283075Z',
            'to','2026-12-07T00:05:01.235633Z','basis','WEEKLY_PEAK_COUNTER_UTC'),
        'dataUsed', jsonb_build_array('membership:' || h.id ||
            '@2026-12-07T00:00:00.454394Z;source=DIRECT_API:donations=586'),
        'reason','Maior contador observado entre os resets coletivos. Retificação do fechamento de 07/12: o pico de 989 pertencia ao ciclo anterior.'
    )), 'Período corrigido pela queda coletiva observada no contador de doações.'
FROM weekly_award a
JOIN clan c ON c.tag=a.clan_tag
JOIN player p ON p.player_tag=a.player_tag
JOIN clan_membership_history h ON h.clan_id=c.id AND h.player_id=p.id
WHERE a.clan_tag='#RQJGC9GV' AND a.week=DATE '2026-12-07' AND a.title='GUARDIAO_DA_FROTA'
  AND a.player_tag='#Y20UUVCC9' AND a.evidence#>>'{result,value}'='989'
  AND h.source='DIRECT_API' AND h.donations=586 AND h.captured_at='2026-12-07T00:00:00.454394Z'
ORDER BY h.id LIMIT 1;

CREATE VIEW effective_weekly_award AS
SELECT a.clan_tag, a.week, a.title, a.player_tag, coalesce(c.evidence, a.evidence) AS evidence
FROM weekly_award a LEFT JOIN weekly_award_correction c USING (clan_tag, week, title);
