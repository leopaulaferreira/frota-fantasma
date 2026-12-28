-- Existing weekly titles remain immutable; the seasonal rollout starts here.
create table immortal_rollout (
    singleton boolean primary key default true check (singleton),
    enabled_at timestamptz not null default now()
);
insert into immortal_rollout default values;

create table immortal_season_award (
    clan_tag varchar(32) not null,
    season_id integer not null,
    war_id bigint not null references war(id),
    week date not null,
    winner_tag varchar(32) not null,
    finalized_at timestamptz not null default now(),
    result jsonb not null,
    primary key (clan_tag, season_id)
);
create trigger immutable_immortal_season before update or delete on immortal_season_award
    for each row execute function reject_recommendation_history_change();
