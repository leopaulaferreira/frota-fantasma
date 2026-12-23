import { useState } from "react";
import {
  Clock3,
  Layers3,
  Swords,
  Hourglass,
  CircleCheck,
  CircleHelp,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Empty, Heading, QueryState } from "../components/ui";
import { tagPath, useApi } from "../lib/api";
import {
  periodWeekday,
  groupDecks,
  deckStatus,
  type DeckRow,
} from "../lib/warToday";

type Day = {
  period: number;
  type: string;
  capturedAt: string;
  rosterAt: string | null;
  members: DeckRow[];
};
type FinalScore = { tag: string; name: string; medals: number | null; decks: number | null };
type Season = { start: string | null; latestPeriod: number; days: Day[]; closings: Record<number, FinalScore[]> };

function periodDate(start: string, period: number) {
  const date = new Date(start + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + period);
  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });
}

const pointsFormat = new Intl.NumberFormat("pt-BR");

const timestamp = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});

const collectionClock = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const collectionDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
});

function DeckList({ rows }: { rows: DeckRow[] }) {
  if (!rows.length) return null;
  return (
    <table className="war-day-table">
      <thead>
        <tr>
          <th scope="col">Membro</th>
          <th scope="col">Pontos</th>
          <th scope="col">Decks</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(row => (
          <tr key={row.tag}>
            <th scope="row"><Link to={`/membros/${tagPath(row.tag)}`}>{row.name}</Link></th>
            <td aria-label={row.dailyPoints == null ? "Pontos indisponíveis" : undefined}
              title={row.dailyPoints == null ? "Pontos indisponíveis" : undefined}>
              {row.dailyPoints == null ? "—" : pointsFormat.format(row.dailyPoints)}
            </td>
            <td>
              {row.decks === null ? "Sem leitura" : (
                <span className="war-deck-score">
                  <span className="war-deck-pips" aria-hidden="true">
                    {[1, 2, 3, 4].map(slot => (
                      <i key={slot} className={slot <= row.decks! ? "used" : undefined} />
                    ))}
                  </span>
                  {row.decks} / 4
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RosterDecks({ day }: { day: Day }) {
  const groups = groupDecks(day.members);
  return day.members.length ? (
    <>
      <div className="war-today-groups">
        <section className="panel war-group done">
          <h2>
            <CircleCheck size={18} aria-hidden="true" />
            Concluíram os ataques{" "}
            <span className="war-count">{groups.done.length}</span>
          </h2>
          <DeckList rows={groups.done} />
        </section>
        <section className="panel war-group started">
          <h2>
            <Layers3 size={18} aria-hidden="true" />
            Uso parcial de decks{" "}
            <span className="war-count">{groups.started.length}</span>
          </h2>
          <DeckList rows={groups.started} />
        </section>
        <section className="panel war-group waiting">
          <h2>
            <Hourglass size={18} aria-hidden="true" />
            Nenhum ataque observado{" "}
            <span className="war-count">{groups.waiting.length}</span>
          </h2>
          <DeckList rows={groups.waiting} />
        </section>
      </div>
      {groups.unknown.length > 0 && (
        <details className="panel">
          <summary>
            <CircleHelp size={18} aria-hidden="true" />
            Sem leitura de decks{" "}
            <span className="war-count">{groups.unknown.length}</span>
          </summary>
          <DeckList rows={groups.unknown} />
        </details>
      )}
    </>
  ) : (
    <Empty>Sem elenco histórico para esta leitura.</Empty>
  );
}

function isBattle(day?: Day) {
  return ["warday", "colosseum"].includes(day?.type?.toLowerCase() ?? "");
}

const closingReasons = {
  decks: "Só decks", medals: "Só medalhas", both: "Decks e medalhas",
  partial: "Abaixo em uma meta · outra sem leitura",
} as const;

function missedGoal(score?: FinalScore): keyof typeof closingReasons | null {
  if (!score) return null;
  const decks = score.decks != null && score.decks < 16;
  const medals = score.medals != null && score.medals < 1600;
  if (!decks && !medals) return null;
  if (score.decks == null || score.medals == null) return "partial";
  if (decks && medals) return "both";
  return decks ? "decks" : "medals";
}

function WeekMatrix({
  days,
  periods,
  latestPeriod,
  closing,
  start,
}: {
  days: Map<number, Day>;
  periods: number[];
  closing?: FinalScore[];
  latestPeriod: number;
  start: string;
}) {
  const [onlyRepeated, setOnlyRepeated] = useState(false);
  const [onlyBelowGoal, setOnlyBelowGoal] = useState(false);
  const [reasonFilter, setReasonFilter] = useState("");
  const [onlyCurrent, setOnlyCurrent] = useState(false);
  const roster = useApi<{tag: string}[]>("/clan/members", 60000);
  const currentTags = new Set(roster.data?.map(p => p.tag));
  const filterClosing = closing != null && onlyBelowGoal;
  const rows = new Map<string, { name: string; cells: Map<number, DeckRow> }>();
  const observedPeriods = periods.filter(
    (period) =>
      period <= latestPeriod &&
      days.get(period)?.type?.toLowerCase() !== "training",
  );
  for (const period of observedPeriods) {
    const reading = days.get(period);
    if (!reading || !isBattle(reading)) continue;
    for (const member of reading.members) {
      const row = rows.get(member.tag) ?? {
        name: member.name,
        cells: new Map<number, DeckRow>(),
      };
      row.cells.set(period, member);
      row.name = member.name;
      rows.set(member.tag, row);
    }
  }
  const scores = new Map(closing?.map(score => [score.tag, score]));
  for (const score of scores.values()) {
    if (!rows.has(score.tag)) rows.set(score.tag, { name: score.name, cells: new Map() });
  }
  const candidates = Array.from(rows, ([tag, row]) => {
    const counts = { done: 0, started: 0, waiting: 0, unknown: 0 };
    for (const period of observedPeriods) {
      counts[deckStatus(row.cells.get(period)?.decks)]++;
    }
    const score = scores.get(tag);
    return { tag, row, counts, score, reason: missedGoal(score) };
  })
    .filter(
      ({ counts }) => !onlyRepeated || counts.started + counts.waiting >= 2,
    )
    .filter(({tag}) => !onlyCurrent || currentTags.has(tag));
  const belowGoal = candidates.filter(p => p.reason != null);
  const visibleRows = (filterClosing ? belowGoal : candidates)
    .filter(p => !filterClosing || !reasonFilter || p.reason === reasonFilter)
    .sort((a, b) => a.row.name.localeCompare(b.row.name, "pt-BR"));
  const columns = periods.map((period) => {
    const day = days.get(period);
    const date = periodDate(start, period);
    const instant = day ? new Date(day.capturedAt) : null;
    const time = instant
      ? collectionClock.format(instant).replace(":", "h")
      : "";
    const capturedDate = instant ? collectionDate.format(instant) : "";
    return {
      period,
      day,
      date,
      time,
      capturedDate: capturedDate !== date ? capturedDate : "",
    };
  });
  return (
    <details className="panel season-matrix">
      <summary>
        <Layers3 size={18} />
        Resumo semanal por membro <span className="war-count">{rows.size}</span>
      </summary>
      {rows.size ? (
        <>
          <label className="check">
            <input type="checkbox" checked={onlyCurrent} disabled={!roster.data}
              onChange={e => setOnlyCurrent(e.target.checked)} />
            Somente membros atuais
          </label>
          {roster.isError && !roster.data && <p role="status">Elenco atual indisponível. <button onClick={() => roster.refetch()}>Tentar novamente</button></p>}
          <label className="check">
            <input
              type="checkbox"
              checked={onlyRepeated}
              onChange={(e) => setOnlyRepeated(e.target.checked)}
            />
            Uso parcial ou zero decks em 2 ou mais dias
          </label>
          <label className="check">
            <input type="checkbox" checked={filterClosing} disabled={closing == null}
              onChange={e => { setOnlyBelowGoal(e.target.checked); setReasonFilter(""); }} />
            Menos de 16 decks ou de 1.600 medalhas no fechamento oficial
          </label>
          {filterClosing && <label>Meta que faltou
            <select value={reasonFilter} onChange={e => setReasonFilter(e.target.value)}>
              <option value="">Qualquer meta ({belowGoal.length})</option>
              {Object.entries(closingReasons).map(([key, label]) =>
                <option key={key} value={key}>{label} ({belowGoal.filter(p => p.reason === key).length})</option>)}
            </select>
          </label>}
          {(onlyCurrent || onlyRepeated || filterClosing) && (
            <p role="status" className="muted">
              {visibleRows.length} de {rows.size} membros nesta seleção.
            </p>
          )}
          {visibleRows.length ? (
            <div className="table-scroll">
              <table>
                <caption>
                  Última coleta da corrida em cada dia de batalha · horários de
                  São Paulo. Os totais incluem os períodos até a última coleta
                  da temporada.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Membro</th>
                    <th scope="col">Dias por situação</th>
                    {columns.map(({ period, date, day }) => (
                      <th scope="col" key={period}>
                        {periodWeekday(period)} · {date}
                        <small>
                          {day
                            ? timestamp.format(new Date(day.capturedAt))
                            : period <= latestPeriod
                              ? "Sem coleta"
                              : "Próximo período"}
                        </small>
                      </th>
                    ))}
                    <th scope="col">Fechamento oficial</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map(({ tag, row, counts, score, reason }) => (
                    <tr key={tag}>
                      <th scope="row">
                        <Link to={`/membros/${tagPath(tag)}`}>{row.name}</Link>
                      </th>
                      <td>
                        <div className="season-week-counts">
                          <span>
                            <b>{counts.done}</b> com 4 decks
                          </span>
                          <span>
                            <b>{counts.started}</b> parciais
                          </span>
                          <span>
                            <b>{counts.waiting}</b> com zero
                          </span>
                          <span>
                            <b>{counts.unknown}</b> sem leitura
                          </span>
                        </div>
                      </td>
                      {columns.map(({ period, day, time, capturedDate }) => {
                        if (period > latestPeriod)
                          return (
                            <td key={period} className="muted">
                              Próximo período
                            </td>
                          );
                        if (day?.type?.toLowerCase() === "training")
                          return (
                            <td key={period} className="muted">
                              Treino
                            </td>
                          );
                        const reading = row.cells.get(period);
                        const decks = reading?.decks;
                        const status = deckStatus(decks);
                        return (
                          <td key={period}>
                            <span className="season-cell" data-status={status}>
                              {status === "unknown" || !day ? (
                                "Sem leitura"
                              ) : (
                                <>
                                  <span className="season-cell-points" title={reading?.dailyPoints == null ? "Pontos indisponíveis" : undefined}>
                                    {reading?.dailyPoints == null ? "—" : pointsFormat.format(reading.dailyPoints)} pts
                                  </span>{" "}
                                  <b>{decks}/4</b>{" "}
                                  <time dateTime={day.capturedAt}>
                                    até {time}
                                    {capturedDate && ` de ${capturedDate}`}
                                  </time>
                                </>
                              )}
                            </span>
                          </td>
                        );
                      })}
                      <td>{score ? <>
                        {reason && <span className="closing-shortfall">{closingReasons[reason]}</span>}
                        <b>{score.decks ?? "—"}/16 decks</b>
                        <small>{score.medals == null ? "Medalhas indisponíveis" : pointsFormat.format(score.medals) + " medalhas"}</small>
                      </> : <span className="muted">{closing ? "Sem registro individual" : "Aguardando resultado"}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>
              {filterClosing
                ? "Nenhum membro nesta seleção com resultado oficial abaixo das metas."
                : onlyCurrent ? "Nenhum membro do elenco atual nesta seleção."
                : "Nenhum membro com uso parcial ou zero em dois dias de batalha desta semana."}
            </Empty>
          )}
        </>
      ) : (
        <Empty>Sem leituras de batalha nesta semana.</Empty>
      )}
    </details>
  );
}

function SeasonView({ season, start }: { season: Season; start: string }) {
  const [choice, setChoice] = useState<number | null>(null);
  const selected = choice ?? season.latestPeriod;
  const week = Math.floor(selected / 7);
  const days = new Map(season.days.map((d) => [d.period, d]));
  const periods = [3, 4, 5, 6].map((offset) => week * 7 + offset);
  const day = days.get(selected);
  const battle = isBattle(day);
  const captured = day?.members.filter((m) => m.decks != null) ?? [];
  const completed = captured.filter((m) => m.decks === 4).length;
  function selectWeek(w: number) {
    if (w === Math.floor(season.latestPeriod / 7)) setChoice(null);
    else
      setChoice(
        season.days
          .filter((d) => Math.floor(d.period / 7) === w && d.period % 7 >= 3)
          .at(-1)?.period ?? w * 7 + 3,
      );
  }
  return (
    <>
      <section className="panel season-console">
        <header>
          <label>
            Semana da temporada
            <select
              value={week}
              onChange={(e) => selectWeek(Number(e.target.value))}
            >
              {Array.from(
                { length: Math.floor(season.latestPeriod / 7) + 1 },
                (_, w) => (
                  <option key={w} value={w}>
                    Semana {w + 1} · {periodDate(start, w * 7)} a{" "}
                    {periodDate(start, w * 7 + 6)}
                  </option>
                ),
              )}
            </select>
          </label>
          <span className="season-origin">
            <Clock3 size={15} />
            Última coleta da temporada{" "}
            <b>
              {timestamp.format(
                new Date(days.get(season.latestPeriod)!.capturedAt),
              )}{" "}
              (SP)
            </b>
          </span>
        </header>
        <nav aria-label="Dias de batalha" className="season-days">
          {(season.latestPeriod % 7 < 3 &&
          week === Math.floor(season.latestPeriod / 7)
            ? [season.latestPeriod, ...periods]
            : periods
          ).map((p) => {
            const reading = days.get(p);
            return (
              <button
                type="button"
                key={p}
                aria-pressed={p === selected}
                onClick={() => setChoice(p === season.latestPeriod ? null : p)}
              >
                <span>
                  {p % 7 < 3 ? "Treino" : periodWeekday(p)}{" "}
                  <b>{periodDate(start, p)}</b>
                </span>
                <small>
                  {reading
                    ? `${reading.members.filter((m) => m.decks != null).length} com leitura`
                    : p > season.latestPeriod
                      ? "Próximo período"
                      : "Sem coleta"}
                </small>
              </button>
            );
          })}
        </nav>
      </section>
      <WeekMatrix
        days={days}
        periods={periods}
        closing={season.closings?.[week]}
        latestPeriod={season.latestPeriod}
        start={start}
      />
      {day && battle ? (
        <>
          <section className="season-reading">
            <div>
              <h2>
                <Swords size={20} />
                Batalha de {periodWeekday(selected)}
              </h2>
              <small>
                Última leitura de {timestamp.format(new Date(day.capturedAt))}{" "}
                (SP)
              </small>
            </div>
            <div className="season-completion">
              <strong>
                {completed} / {captured.length}
              </strong>
              <span>com 4 decks entre os observados</span>
              <progress
                aria-label="Membros observados com quatro decks"
                value={completed}
                max={captured.length || 1}
              />
            </div>
          </section>
          <RosterDecks day={day} />
        </>
      ) : (
        <Empty>
          {day
            ? day.type?.toLowerCase() === "training"
              ? "Dia de treino."
              : "Dia de batalha ainda não confirmado."
            : selected > season.latestPeriod
              ? "Aguardando este período da corrida."
              : "Sem coleta registrada neste dia."}
        </Empty>
      )}
    </>
  );
}

export function WarSeason() {
  const query = useApi<Season>("/wars/season", 60000);
  return (
    <div className="war-today war-season">
      <Heading title="Guerra da temporada" eyebrow="PARTICIPAÇÃO DO CLÃ" />
      <QueryState query={query}>
        {query.data?.start && query.data.days.length ? (
          <SeasonView
            key={query.data.start}
            start={query.data.start}
            season={query.data}
          />
        ) : (
          <Empty>Aguardando a primeira coleta da corrida.</Empty>
        )}
      </QueryState>
    </div>
  );
}
