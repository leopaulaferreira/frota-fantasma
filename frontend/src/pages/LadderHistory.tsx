import { useState } from "react";
import {
  TrendingUp,
  Mountain,
  CalendarDays,
  Activity,
} from "lucide-react";
import { artInteraction } from "../components/royale";
import { Link } from "react-router-dom";
import { Heading, QueryState, Empty } from "../components/ui";
import { useApi, date } from "../lib/api";

type Point = { capturedAt: string; trophies: number; source: string };
type Closing = Point & { week: string; era: string };
type History = {
  start: string;
  end: string;
  tag: string;
  members: { tag: string; name: string; active: boolean }[];
  points: Point[];
  closings: Closing[];
};
type Monitoring = {
  enabled: boolean;
  nextScheduledAt: string;
  missingPlayers: { tag: string }[];
  runs: {
    id: string;
    referenceDate: string;
    status: string;
    collected: number;
    expected: number;
    late: number;
  }[];
};
const zone = "America/Sao_Paulo";
const number = new Intl.NumberFormat("pt-BR");
const stamp = new Intl.DateTimeFormat("pt-BR", {
  timeZone: zone,
  dateStyle: "short",
  timeStyle: "short",
});
const calendar = new Intl.DateTimeFormat("sv-SE", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dateTime = (s: string) => stamp.format(new Date(s));
const dayOf = (p: Point) => calendar.format(new Date(p.capturedAt));
const signed = (n: number) => (n > 0 ? "+" : "") + number.format(n);
const hour = 3600000;

function Plot({
  data,
  points,
  daily,
}: {
  data: History;
  points: Point[];
  daily: boolean;
}) {
  const values = [...data.points, ...data.closings].map((p) => p.trophies);
  const low = Math.min(...values) - 1,
    high = Math.max(...values) + 1;
  const start = Date.parse(data.start),
    end = Date.parse(data.end);
  const x = (p: Point) =>
    65 + (690 * (Date.parse(p.capturedAt) - start)) / Math.max(1, end - start);
  const y = (v: number) => 170 - ((v - low) / (high - low)) * 145;
  return (
    <svg
      className="ladder-chart"
      viewBox="0 0 800 210"
      role="img"
      aria-label="Histórico de troféus observados"
    >
      {[low, Math.round((low + high) / 2), high].map((v, i) => (
        <g key={i}>
          <path d={`M60 ${y(v)} H760`} stroke="currentColor" opacity=".18" />
          <text x="53" y={y(v) + 4} textAnchor="end">
            {number.format(v)}
          </text>
        </g>
      ))}
      {points.map((p, i) => {
        const prev = points[i - 1];
        const connect =
          prev &&
          (daily
            ? Date.parse(dayOf(p)) - Date.parse(dayOf(prev)) === 86400000
            : Date.parse(p.capturedAt) - Date.parse(prev.capturedAt) <= hour);
        return (
          <g key={p.capturedAt + p.trophies}>
            {connect && (
              <line
                x1={x(prev)}
                y1={y(prev.trophies)}
                x2={x(p)}
                y2={y(p.trophies)}
                stroke="#79dfce"
                strokeWidth="2"
              />
            )}
            <circle cx={x(p)} cy={y(p.trophies)} r="3.5" fill="#79dfce">
              <title>
                {dateTime(p.capturedAt)} · {number.format(p.trophies)} troféus ·{" "}
                {p.source}
              </title>
            </circle>
          </g>
        );
      })}
      {data.closings.map((p) => (
        <path
          key={p.week}
          transform={`translate(${x(p)} ${y(p.trophies)})`}
          d="M0 -6 L6 0 0 6 -6 0Z"
          fill="#f2cc7a"
        >
          <title>
            Fechamento · {dateTime(p.capturedAt)} · {p.trophies}
          </title>
        </path>
      ))}
      <text x="60" y="202">
        {dateTime(data.start)}
      </text>
      <text x="760" y="202" textAnchor="end">
        {dateTime(data.end)}
      </text>
    </svg>
  );
}

function TrophyHistory({ data }: { data: History }) {
  const [limit, setLimit] = useState(30);
  const [detail, setDetail] = useState("");
  const points = data.points;
  const latest = points.at(-1);
  const peak = points.reduce<Point | undefined>(
    (best, p) => (!best || p.trophies > best.trophies ? p : best),
    undefined,
  );
  const days = new Map<string, Point[]>();
  for (const p of points) {
    const day = dayOf(p);
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(p);
  }
  const daily = Date.parse(data.end) - Date.parse(data.start) > 7 * 24 * hour;
  const plot = daily
    ? [...days.values()].map((group) => group[group.length - 1])
    : points;
  const readings = daily && detail ? (days.get(detail) ?? []) : points;
  const delta =
    points.length > 1
      ? signed(points[points.length - 1].trophies - points[0].trophies)
      : "—";
  return (
    <>
      {latest && peak ? (
        <div className="ladder-totals">
          <article className="panel">
            <span className="ladder-stat-label">
              <span className="ladder-cup" aria-hidden="true" />
              Último saldo observado
            </span>
            <strong>{number.format(latest.trophies)}</strong>
            <small>{dateTime(latest.capturedAt)}</small>
          </article>
          <article className="panel">
            <span className="ladder-stat-label">
              <TrendingUp aria-hidden="true" size={19} />
              Variação no período
            </span>
            <strong>{delta}</strong>
            <small>
              {points.length} {points.length === 1 ? "leitura" : "leituras"}
            </small>
          </article>
          <article className="panel">
            <span className="ladder-stat-label">
              <Mountain aria-hidden="true" size={19} />
              Pico observado
            </span>
            <strong>{number.format(peak.trophies)}</strong>
            <small>{dateTime(peak.capturedAt)}</small>
          </article>
        </div>
      ) : (
        <Empty>Sem leituras de troféus deste membro no período.</Empty>
      )}
      {(latest || data.closings.length > 0) && (
        <section className="panel ladder-plot-panel">
          <h2>
            {daily
              ? "Último saldo de cada dia observado"
              : "Troféus por captura"}
          </h2>
          <Plot points={plot} data={data} daily={daily} />
          {data.closings.length > 0 && <p>◆ Fechamento semanal</p>}
          {daily && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Dia</th>
                    <th>Último saldo</th>
                    <th>Mínimo</th>
                    <th>Máximo</th>
                    <th>Leituras</th>
                  </tr>
                </thead>
                <tbody>
                  {[...days.entries()].reverse().map(([day, group]) => (
                    <tr key={day}>
                      <td>
                        <button
                          onClick={() => {
                            setDetail(day);
                            setLimit(30);
                          }}
                        >
                          {date(day)}
                        </button>
                      </td>
                      <td>{number.format(group[group.length - 1].trophies)}</td>
                      <td>
                        {number.format(
                          Math.min(...group.map((p) => p.trophies)),
                        )}
                      </td>
                      <td>
                        {number.format(
                          Math.max(...group.map((p) => p.trophies)),
                        )}
                      </td>
                      <td>{group.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(!daily || detail) && (
            <details open={daily || undefined} key={detail}>
              <summary>
                Leituras {detail && daily ? date(detail) : "do período"}
              </summary>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Horário de São Paulo</th>
                      <th>Troféus</th>
                      <th>Variação</th>
                      <th>Origem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readings
                      .slice(-limit)
                      .reverse()
                      .map((p, i) => {
                        const prev = readings[readings.length - 2 - i];
                        return (
                          <tr key={p.capturedAt + p.trophies}>
                            <td>{dateTime(p.capturedAt)}</td>
                            <td>{number.format(p.trophies)}</td>
                            <td>
                              {prev ? signed(p.trophies - prev.trophies) : "—"}
                            </td>
                            <td>{p.source}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
              {readings.length > limit && (
                <button onClick={() => setLimit(limit + 50)}>
                  Mostrar mais leituras
                </button>
              )}
            </details>
          )}
        </section>
      )}
      <section className="panel">
        <h2 className="ladder-section-title">
          <CalendarDays aria-hidden="true" />
          Fechamentos semanais
        </h2>
        {data.closings.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Semana</th>
                  <th>Captura</th>
                  <th>Troféus</th>
                  <th>Origem / versão</th>
                </tr>
              </thead>
              <tbody>
                {data.closings.map((p) => (
                  <tr key={p.week}>
                    <td>{date(p.week)}</td>
                    <td>{dateTime(p.capturedAt)}</td>
                    <td>{number.format(p.trophies)}</td>
                    <td>
                      {p.source} / {p.era}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>
            Ainda não há fechamento semanal para este membro no período.
          </Empty>
        )}
        <Link to="/premiacoes">Consultar premiação →</Link>
      </section>
    </>
  );
}

export function LadderHistory() {
  const [tag, setTag] = useState("");
  const [period, setPeriod] = useState("7");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const params = new URLSearchParams({
    days: period === "custom" ? "7" : period,
  });
  if (tag) params.set("tag", tag);
  if (period === "custom" && from) params.set("from", from);
  if (period === "custom" && to) params.set("to", to);
  const q = useApi<History>("/ladder/timeline?" + params, 60000);
  const monitoring = useApi<Monitoring>("/ladder/monitoring");
  return (
    <div className="ladder-page">
      <div className="ladder-arena-stage" {...artInteraction}><Heading title="Evolução da Ladder" eyebrow="TROFÉUS DOS MEMBROS" /></div>
      <p className="ladder-context">
        Com o backend ligado, o elenco é consultado a cada 30 minutos.
        Intervalos sem coleta ficam em branco. Horários de São Paulo.
      </p>
      <div className="panel filters ladder-controls">
        <label>
          Membro{" "}
          <select
            aria-label="Membro"
            value={tag || q.data?.tag || ""}
            onChange={(e) => setTag(e.target.value)}
          >
            {q.data?.members.map((m) => (
              <option key={m.tag} value={m.tag}>
                {m.name} · {m.tag}
                {m.active ? "" : " (ex-membro)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Período{" "}
          <select
            aria-label="Período"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option value="1">24 horas</option>
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
            <option value="90">90 dias</option>
            <option value="custom">Personalizado</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <label>
              De{" "}
              <input
                type="date"
                value={from}
                max={to}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              Até{" "}
              <input
                type="date"
                value={to}
                min={from}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      <QueryState query={q}>
        {q.data && <TrophyHistory key={params.toString()} data={q.data} />}
      </QueryState>
      <section className="panel">
        <h2 className="ladder-section-title">
          <Activity aria-hidden="true" />
          Coletas diárias recentes
        </h2>
        <QueryState query={monitoring}>
          {monitoring.data && (
            <>
              <p>
                {monitoring.data.enabled
                  ? "Coleta habilitada"
                  : "Coleta desabilitada"}{" "}
                · Próximo horário diário:{" "}
                {dateTime(monitoring.data.nextScheduledAt)} · Perfis pendentes
                hoje: {monitoring.data.missingPlayers.length}
              </p>
              {monitoring.data.runs.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Dia</th>
                        <th>Status</th>
                        <th>Capturados / esperados</th>
                        <th>Atrasados</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monitoring.data.runs.map((r) => (
                        <tr key={r.id}>
                          <td>{date(r.referenceDate)}</td>
                          <td>{r.status}</td>
                          <td>
                            {r.collected} / {r.expected}
                          </td>
                          <td>{r.late}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty>Nenhuma coleta diária registrada.</Empty>
              )}
            </>
          )}
        </QueryState>
      </section>
    </div>
  );
}
