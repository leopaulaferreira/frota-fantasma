CREATE TABLE ladder_schedule (
    clan_tag VARCHAR(32) PRIMARY KEY,
    started_at TIMESTAMPTZ NOT NULL,
    first_date DATE NOT NULL
);
CREATE TABLE ladder_run (
    id UUID PRIMARY KEY,
    clan_tag VARCHAR(32) NOT NULL,
    reference_date DATE NOT NULL,
    kind VARCHAR(16) NOT NULL CHECK(kind IN ('INITIAL','SCHEDULED','DIAGNOSTIC')),
    scheduled_at TIMESTAMPTZ NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    completed_at TIMESTAMPTZ,
    status VARCHAR(16) NOT NULL CHECK(status IN ('RUNNING','PARTIAL','SUCCESS','MISSED')),
    roster_loaded BOOLEAN NOT NULL DEFAULT FALSE,
    attempts INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX ladder_daily_run ON ladder_run(clan_tag,reference_date) WHERE kind<>'DIAGNOSTIC';
CREATE TABLE ladder_target (
    run_id UUID NOT NULL REFERENCES ladder_run(id),
    player_tag VARCHAR(32) NOT NULL,
    player_name VARCHAR(255) NOT NULL,
    role VARCHAR(40),
    PRIMARY KEY(run_id,player_tag)
);
CREATE TABLE ladder_snapshot (
    id BIGSERIAL PRIMARY KEY,
    run_id UUID NOT NULL REFERENCES ladder_run(id),
    clan_tag VARCHAR(32) NOT NULL,
    player_tag VARCHAR(32) NOT NULL,
    player_name VARCHAR(255) NOT NULL,
    role VARCHAR(40),
    profile_clan_tag VARCHAR(32),
    trophies INTEGER NOT NULL CHECK(trophies>=0),
    reference_date DATE NOT NULL,
    scheduled_at TIMESTAMPTZ NOT NULL,
    captured_at TIMESTAMPTZ NOT NULL,
    kind VARCHAR(16) NOT NULL CHECK(kind IN ('INITIAL','SCHEDULED','DIAGNOSTIC')),
    weekly_closing BOOLEAN NOT NULL,
    late BOOLEAN NOT NULL,
    record_era VARCHAR(100) NOT NULL,
    UNIQUE(run_id,player_tag),
    CHECK(NOT weekly_closing OR (kind='SCHEDULED' AND NOT late AND extract(isodow FROM reference_date)=1)),
    CHECK(captured_at>=scheduled_at)
);
CREATE UNIQUE INDEX ladder_daily_player ON ladder_snapshot(clan_tag,player_tag,reference_date) WHERE kind<>'DIAGNOSTIC';
CREATE INDEX ladder_history ON ladder_snapshot(clan_tag,reference_date,player_tag);
CREATE TRIGGER immutable_ladder_snapshot BEFORE UPDATE OR DELETE ON ladder_snapshot
    FOR EACH ROW EXECUTE FUNCTION reject_recommendation_history_change();
CREATE TABLE ladder_failure (
    id BIGSERIAL PRIMARY KEY,
    run_id UUID NOT NULL REFERENCES ladder_run(id),
    player_tag VARCHAR(32),
    occurred_at TIMESTAMPTZ NOT NULL,
    code VARCHAR(100) NOT NULL
);
ALTER TABLE legendary_cycle DROP CONSTRAINT legendary_cycle_record_source_check;
ALTER TABLE legendary_cycle ALTER COLUMN record_source TYPE VARCHAR(24);
ALTER TABLE legendary_cycle ADD CONSTRAINT legendary_cycle_record_source_check
    CHECK(record_source IN ('OBSERVED','OFFICIAL_API','WEEKLY_CLOSING'));
ALTER TABLE legendary_snapshot ADD COLUMN ladder_snapshot_id BIGINT REFERENCES ladder_snapshot(id);
