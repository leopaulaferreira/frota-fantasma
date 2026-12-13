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
import { ApiError, tagPath, useApi } from "../lib/api";
import {
  captureIsToday,
  periodWeekday,
  groupDecks,
  type DeckRow,
  type Member,
  type Participant,
} from "../lib/warToday";

type Race = {
  snapshot: {
    capturedAt: string;
    periodIndex: number | null;
    periodType: string | null;
  };
  race: { clan: { participants?: Participant[] | null } };
};

const timestamp = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});

function DeckList({ rows }: { rows: DeckRow[] }) {
  return (
    <ul className="war-today-list">
      {rows.map((row) => (
        <li key={row.tag}>
          <Link to={`/membros/${tagPath(row.tag)}`}>{row.name}</Link>
          <span className="war-deck-score">
            {row.decks !== null && (
              <span className="war-deck-pips" aria-hidden="true">
                {[1, 2, 3, 4].map((slot) => (
                  <i
                    key={slot}
                    className={slot <= row.decks! ? "used" : undefined}
                  />
                ))}
              </span>
            )}
            {row.decks === null ? "Sem leitura" : `${row.decks} / 4`}
          </span>
        </li>
      ))}
    </ul>
  );
}

function RosterDecks({ participants }: { participants: Participant[] }) {
  const roster = useApi<Member[]>("/clan/members", 60000);
  const groups = groupDecks(roster.data ?? [], participants);
  return (
    <QueryState query={roster}>
      {roster.data?.length ? (
        <>
          <div className="war-today-groups">
            <section className="panel war-group waiting">
              <h2>
                <Hourglass size={18} aria-hidden="true" />
                Ainda não começaram{" "}
                <span className="war-count">{groups.waiting.length}</span>
              </h2>
              <DeckList rows={groups.waiting} />
            </section>
            <section className="panel war-group started">
              <h2>
                <Layers3 size={18} aria-hidden="true" />
                Já começaram{" "}
                <span className="war-count">{groups.started.length}</span>
              </h2>
              <DeckList rows={groups.started} />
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
          <details className="panel">
            <summary>
              <CircleCheck size={18} aria-hidden="true" />
              Concluíram no período{" "}
              <span className="war-count">{groups.done.length}</span>
            </summary>
            <DeckList rows={groups.done} />
          </details>
        </>
      ) : (
        <Empty>Elenco indisponível para esta consulta.</Empty>
      )}
    </QueryState>
  );
}

export function WarToday() {
  const current = useApi<Race>("/wars/current", 60000);
  const snapshot = current.data?.snapshot;
  const period = snapshot?.periodType?.toLowerCase();
  const weekday = periodWeekday(snapshot?.periodIndex ?? null);
  const missing =
    current.error instanceof ApiError && current.error.status === 404;
  return (
    <div className="war-today">
      <Heading title="Guerra de hoje" eyebrow="DECKS DO CLÃ">
        {snapshot && (
          <div className="war-capture">
            {(period === "warday" || period === "colosseum") && (
              <strong>
                <Swords size={16} aria-hidden="true" />
                {weekday ? `Dia de batalha de ${weekday}` : "Dia de batalha"}
              </strong>
            )}
            <span>
              <Clock3 size={15} aria-hidden="true" />
              Última coleta
              <time dateTime={snapshot.capturedAt}>
                {timestamp.format(new Date(snapshot.capturedAt))} (SP)
              </time>
            </span>
          </div>
        )}
      </Heading>
      {missing ? (
        <Empty>Aguardando a primeira coleta da corrida.</Empty>
      ) : (
        <QueryState query={current}>
          {snapshot && (
            <>
              {!captureIsToday(
                snapshot.capturedAt,
                new Date(current.dataUpdatedAt),
              ) ? (
                <Empty>Aguardando a primeira coleta de hoje.</Empty>
              ) : period === "warday" || period === "colosseum" ? (
                <RosterDecks
                  participants={current.data?.race.clan.participants ?? []}
                />
              ) : (
                <Empty>
                  {period === "training"
                    ? "Dia de treino."
                    : "Dia de batalha ainda não confirmado."}
                </Empty>
              )}
            </>
          )}
        </QueryState>
      )}
    </div>
  );
}
