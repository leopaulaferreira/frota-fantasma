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
          <span>{row.decks === null ? "Sem leitura" : `${row.decks} / 4`}</span>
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
            <section className="panel">
              <h2>Ainda não começaram ({groups.waiting.length})</h2>
              <DeckList rows={groups.waiting} />
            </section>
            <section className="panel">
              <h2>Já começaram ({groups.started.length})</h2>
              <DeckList rows={groups.started} />
            </section>
          </div>
          {groups.unknown.length > 0 && (
            <details className="panel">
              <summary>Sem leitura de decks ({groups.unknown.length})</summary>
              <DeckList rows={groups.unknown} />
            </details>
          )}
          <details className="panel">
            <summary>Concluíram no período ({groups.done.length})</summary>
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
      <Heading title="Guerra de hoje" eyebrow="DECKS DO CLÃ" />
      {missing ? (
        <Empty>Aguardando a primeira coleta da corrida.</Empty>
      ) : (
        <QueryState query={current}>
          {snapshot && (
            <>
              <p>
                Última coleta da corrida ·{" "}
                <time dateTime={snapshot.capturedAt}>
                  {timestamp.format(new Date(snapshot.capturedAt))}
                </time>{" "}
                (São Paulo)
              </p>
              {!captureIsToday(
                snapshot.capturedAt,
                new Date(current.dataUpdatedAt),
              ) ? (
                <Empty>Aguardando a primeira coleta de hoje.</Empty>
              ) : period === "warday" || period === "colosseum" ? (
                <>
                  <h2>
                    {weekday
                      ? `Dia de batalha de ${weekday}`
                      : "Dia de batalha"}
                  </h2>
                  <RosterDecks
                    participants={current.data?.race.clan.participants ?? []}
                  />
                </>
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
