import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { Heading, QueryState } from "../components/ui";
import {
  api,
  date,
  format,
  type Evaluation,
  type Highlight,
  type Report,
} from "../lib/api";
import { mondayOf } from "../lib/weeks";
import { title } from "../lib/labels";
import {
  awardStandings,
  useWeeklyBatch,
  type WeeklyTitle,
} from "../lib/weeklyAward";

export function WeeklyAwardDetail({ category }: { category: WeeklyTitle }) {
  const [params, setParams] = useSearchParams();
  const calendar = useQuery({
    queryKey: ["weekly-award-weeks"],
    queryFn: () => api<{ currentWeek: string; publishedWeeks: string[] }>("/recommendations/awards/weeks"),
    refetchInterval: 60000,
  });
  const requested = params.get("week") || "";
  const week = (requested && mondayOf(requested) === requested ? requested : calendar.data?.currentWeek) || "";
  const weeks = [...new Set([week, calendar.data?.currentWeek, ...(calendar.data?.publishedWeeks ?? [])])]
    .filter((w): w is string => Boolean(w)).sort().reverse();
  const batch = useWeeklyBatch(week);
  const id = batch.data?.evaluationId;
  const closed = !!batch.data;
  const published = batch.data?.awards.find((a) => a.title === category);
  const report = useQuery({
    queryKey: ["weekly-award-report", week, id ?? null],
    enabled: Boolean(week) && batch.isSuccess && (!closed || Boolean(published && id)),
    refetchInterval: id ? false : 60000,
    queryFn: async () =>
      id
        ? (await api<Evaluation>("/recommendations/evaluations/" + id)).report
        : await api<Report>("/analytics?week=" + week),
  });
  const result = closed
    ? published?.evidence
    : report.data?.highlights.find((h) => h.title === category);
  const master = closed
    ? batch.data?.awards.find((a) => a.title === "CAPITAO_DA_GUERRA")?.playerTag
    : report.data?.highlights.find((h) => h.title === "CAPITAO_DA_GUERRA")
        ?.playerTag;
  return (
    <>
      <Heading title={title(category)} eyebrow="PREMIAÇÕES">
        {week && <label>Semana da premiação
          <select value={week} onChange={event => {
            const next = new URLSearchParams(params);
            next.set("week", event.target.value);
            setParams(next);
          }}>
            {weeks.map(w => <option key={w} value={w}>{date(w)}{w === calendar.data?.currentWeek ? " · Atual" : ""}</option>)}
          </select>
        </label>}
        <Link to="/premiacoes">Voltar às premiações →</Link>
      </Heading>
      {calendar.isError && <p role="alert">Falha ao carregar as semanas. <button onClick={() => calendar.refetch()}>Tentar novamente</button></p>}
      {!week && calendar.isPending && <p>Carregando semanas…</p>}
      {week && (
        <QueryState query={batch}>
          {closed && !published ? (
            <p>
              Semana de {date(week)} encerrada sem vencedor nesta categoria.
            </p>
          ) : (
            <QueryState query={report}>
              {report.data && (
                <section className="panel">
                  <small className="eyebrow">
                    {closed
                      ? "Resultado publicado"
                      : "Classificação provisória"}{" "}
                    · Semana de {date(week)}
                  </small>
                  {result?.playerTag ? (
                    <Dispute
                      result={result}
                      report={report.data}
                      master={master}
                      closed={closed}
                    />
                  ) : (
                    <p>
                      {closed
                        ? "Semana encerrada sem vencedor nesta categoria."
                        : "Aguardando dados para a classificação da semana."}
                    </p>
                  )}
                </section>
              )}
              {id && (
                <Link to={"/recomendacoes/" + id}>Avaliação original →</Link>
              )}
            </QueryState>
          )}
        </QueryState>
      )}
    </>
  );
}

function Dispute({
  result,
  report,
  master,
  closed,
}: {
  result: Highlight;
  report: Report;
  master?: string | null;
  closed: boolean;
}) {
  const guardian = result.title === "GUARDIAO_DA_FROTA";
  const rows = awardStandings(result, report, master);
  const [first, second] = rows;
  const metric = guardian ? "doações" : "pontos";
  const tied = second?.value != null && first.value === second.value;
  const masterName =
    report.players.find((p) => p.tag === master)?.name || master;
  return (
    <>
      <h2>
        {first.name} · {format(first.value)} {metric}
      </h2>
      <p>
        {closed ? "Venceu" : "Lidera"}{" "}
        {guardian
          ? result.result.period.basis.startsWith("WEEKLY_PEAK_COUNTER")
            ? "pelo maior contador de doações registrado antes do reset."
            : "pelas doações observadas no período."
          : "pela pontuação na guerra."}
        {tied &&
          ` Houve empate em ${metric}. A ordem das tags decidiu a posição.`}
        {!tied &&
          second?.value != null &&
          first.value != null &&
          first.value > second.value &&
          ` Vantagem de ${format(first.value - second.value)} ${metric} sobre ${second.name}.`}
      </p>
      {guardian && masterName && (
        <p className="muted">
          {masterName}{" "}
          {closed ? "recebeu o título de" : "lidera a disputa pelo"} Mestre da
          Guerra e fica fora da classificação do Guardião nesta apuração.
        </p>
      )}
      <h3>
        {rows.length > 1 ? "Classificação da semana" : "Resultado registrado"}
      </h3>
      <div className="table-scroll analytics-table">
        <table aria-label="Resultado da disputa semanal">
          <thead>
            <tr>
              <th>Posição</th>
              <th>Membro</th>
              <th>{guardian ? "Doações observadas" : "Pontos na guerra"}</th>
              <th>{guardian ? "Captura do pico (SP)" : "Decks usados"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.tag}>
                <td>{i + 1}º</td>
                <td>
                  <Link to={"/membros/" + encodeURIComponent(row.tag)}>
                    {row.name}
                  </Link>
                </td>
                <td>{row.value == null ? "Sem leitura" : format(row.value)}</td>
                <td>
                  {guardian ? (
                    row.captured ? (
                      <time dateTime={row.captured}>
                        {new Date(row.captured).toLocaleString("pt-BR", {
                          timeZone: "America/Sao_Paulo",
                        })}
                      </time>
                    ) : (
                      "Sem registro"
                    )
                  ) : row.decks == null ? (
                    "Sem leitura"
                  ) : (
                    format(row.decks)
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!result.result.dataUsed.some((s) =>
        s.startsWith("rankedCandidates=["),
      ) && (
        <p className="muted">
          A classificação dos demais membros não foi registrada neste resultado.
        </p>
      )}
    </>
  );
}
