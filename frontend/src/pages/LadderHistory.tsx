import { useEffect, useId, useRef, useState } from "react";
import { TrendingUp, Mountain, CalendarDays, Activity } from "lucide-react";
import { artInteraction } from "../components/royale";
import { Link, useSearchParams } from "react-router-dom";
import { Heading, QueryState, Empty } from "../components/ui";
import { useApi, date } from "../lib/api";

type Point = { capturedAt: string; trophies: number; source: string };
type Closing = Point & { week: string; era: string };
type Climber = { tag: string; name: string; firstTrophies: number; lastTrophies: number };
type ClanClimb = {
  firstAt: string | null;
  lastAt: string | null;
  compared: number;
  leaders: Climber[];
  ranking: Climber[];
};
type History = {
  clanClimb?: ClanClimb;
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
  const svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(800);
  const [index, setIndex] = useState<number | null>(null);
  const gradient = useId();
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(1, entry.contentRect.width)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const start = Date.parse(data.start),
    end = Date.parse(data.end);
  const all = [
    ...points,
    ...data.closings.map((p) => ({ ...p, source: "Fechamento semanal" })),
  ].sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt));
  const active = index === null ? undefined : all[index];
  const values = [...data.points, ...data.closings].map((p) => p.trophies);
  const min = Math.min(...values),
    max = Math.max(...values);
  const pad = Math.max(2, Math.ceil((max - min) * 0.1));
  const low = Math.max(0, min - pad),
    high = max + pad;
  const left = 54,
    right = width - 20,
    bottom = 208;
  const tx = (time: number) =>
    left + ((right - left) * (time - start)) / Math.max(1, end - start);
  const x = (p: Point) => tx(Date.parse(p.capturedAt));
  const y = (v: number) => bottom - ((bottom - 20) * (v - low)) / (high - low);
  const segments: Point[][] = [];
  for (const p of points) {
    const group = segments.at(-1);
    const prev = group?.at(-1);
    const continuous =
      prev &&
      (daily
        ? Date.parse(dayOf(p)) - Date.parse(dayOf(prev)) === 24 * hour
        : Date.parse(p.capturedAt) - Date.parse(prev.capturedAt) <= hour);
    if (continuous && group) group.push(p);
    else segments.push([p]);
  }
  const short = end - start <= 24 * hour;
  const tickStep = short
    ? (width < 520 ? 6 : 4) * hour
    : Math.max(1, Math.ceil((end - start) / (24 * hour * 7))) * 24 * hour;
  const axisFormat = new Intl.DateTimeFormat(
    "pt-BR",
    short
      ? { timeZone: zone, hour: "2-digit", minute: "2-digit" }
      : {
          timeZone: zone,
          day: "2-digit",
          ...(width >= 520 ? { month: "short" as const } : {}),
        },
  );
  const ticks: number[] = [];
  for (let t = start; t < end; t += tickStep) ticks.push(t);
  function inspect(clientX: number, clientY: number, touch: boolean) {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix || !all.length) return;
    const pos = new DOMPoint(clientX, clientY).matrixTransform(
      matrix.inverse(),
    );
    let nearest = 0,
      nearestX = Infinity,
      direct = -1,
      nearestDistance = touch ? 16 : 9;
    all.forEach((p, i) => {
      const dx = Math.abs(x(p) - pos.x);
      if (dx < nearestX) {
        nearestX = dx;
        nearest = i;
      }
      const distance = Math.hypot(dx, y(p.trophies) - pos.y);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        direct = i;
      }
    });
    setIndex(
      direct >= 0 ? direct : nearestX < (touch ? 32 : 20) ? nearest : null,
    );
  }
  return (
    <div className="ladder-plot">
      <svg
        ref={svg}
        className="ladder-chart"
        viewBox={`0 0 ${width} 250`}
        role="img"
        tabIndex={0}
        aria-label="Histórico de troféus. Use as setas para percorrer as capturas."
        onPointerMove={(e) =>
          inspect(e.clientX, e.clientY, e.pointerType === "touch")
        }
        onPointerDown={(e) => inspect(e.clientX, e.clientY, true)}
        onPointerLeave={(e) => {
          if (e.pointerType !== "touch") setIndex(null);
        }}
        onBlur={() => setIndex(null)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setIndex(null);
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            setIndex((i) =>
              Math.max(
                0,
                Math.min(
                  all.length - 1,
                  (i ?? (e.key === "ArrowRight" ? -1 : all.length)) +
                    (e.key === "ArrowRight" ? 1 : -1),
                ),
              ),
            );
          }
        }}
      >
        <defs>
          <linearGradient
            id={gradient}
            x1="0"
            x2="0"
            y1="0"
            y2="1"
            gradientUnits="objectBoundingBox"
          >
            <stop stopColor="#66e2c9" stopOpacity=".26" />
            <stop offset="1" stopColor="#66e2c9" stopOpacity=".025" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = Math.round(low + ((high - low) * i) / 4);
          return (
            <g key={i}>
              <path
                d={`M${left} ${y(v)} H${right}`}
                className="ladder-gridline"
              />
              <text x={left - 8} y={y(v) + 4} textAnchor="end">
                {number.format(v)}
              </text>
            </g>
          );
        })}
        {ticks.map((t) => (
          <g key={t}>
            <path
              d={`M${tx(t)} 20 V${bottom + 4}`}
              className="ladder-dayline"
            />
            <text x={tx(t)} y={bottom + 25} textAnchor="middle">
              {axisFormat.format(t)}
            </text>
          </g>
        ))}
        {segments.map((group, i) => {
          const path = group
            .map((p, j) => (j ? "L" : "M") + x(p) + " " + y(p.trophies))
            .join(" ");
          return (
            <g key={i}>
              <path
                fill={`url(#${gradient})`}
                d={path + ` V${bottom} H${x(group[0])} Z`}
              />
              <path className="ladder-trace" d={path} />
              {group.map((p) => (
                <circle
                  key={p.capturedAt + p.trophies}
                  cx={x(p)}
                  cy={y(p.trophies)}
                  r={group.length === 1 ? 3 : 1.8}
                  fill="#8de8d5"
                />
              ))}
            </g>
          );
        })}
        {data.closings.map((p) => (
          <path
            key={p.week}
            transform={`translate(${x(p)} ${y(p.trophies)})`}
            d="M0 -6 L6 0 0 6 -6 0Z"
            fill="#f2cc7a"
          />
        ))}
        {active && (
          <g className="ladder-cursor">
            <path d={`M${x(active)} 12 V${bottom}`} strokeDasharray="4 4" />
            <circle cx={x(active)} cy={y(active.trophies)} r="5" />
          </g>
        )}
      </svg>
      {active && (
        <div
          className="ladder-tooltip"
          role="status"
          style={{
            left: Math.max(
              6,
              Math.min(
                width - 180,
                x(active) + (x(active) > width / 2 ? -174 : 12),
              ),
            ),
            top: y(active.trophies) > 105 ? 18 : 123,
          }}
        >
          <strong>{number.format(active.trophies)} troféus</strong>
          <span>{dateTime(active.capturedAt)}</span>
          <small>{active.source}</small>
        </div>
      )}
    </div>
  );
}

type ClimbReference = "PERIOD" | "WEEK" | "CLOSING";
type ClimbControls = {
  reference: ClimbReference;
  period: string;
  onReference: (reference: ClimbReference) => void;
};

function ClimbSelector({ reference, period, onReference, label }: ClimbControls & {label: string}) {
  return <select aria-label={label} className="climb-selector"
    value={period === "7" && reference === "PERIOD" ? "WEEK" : reference}
    onChange={e => onReference(e.target.value as ClimbReference)}>
    <option value="WEEK">Últimos 7 dias</option>
    <option value="CLOSING">Desde o último fechamento</option>
    {period !== "7" && <option value="PERIOD">Período do gráfico</option>}
  </select>;
}

function ClanClimbCard({ climb, onSelect, ...controls }: { climb?: ClanClimb; onSelect: (tag: string) => void } & ClimbControls) {
  const leaders = climb?.leaders ?? [];
  const closing = controls.reference === "CLOSING";
  return <article className="panel">
    <span className="ladder-stat-label"><TrendingUp size={19} aria-hidden="true" />Maior subida do clã</span>
    <ClimbSelector {...controls} label="Referência da maior subida" />
    {leaders.length ? <>
      <strong>{signed(leaders[0].lastTrophies - leaders[0].firstTrophies)} troféus</strong>
      {leaders.length === 1 ? (
        <>
          <button className="climb-link" onClick={() => onSelect(leaders[0].tag)} aria-label={`Ver trajetória de ${leaders[0].name}`}>{leaders[0].name} ↗</button>
          <small>{closing && "Fechamento: "}{number.format(leaders[0].firstTrophies)} → {closing && "Atual: "}{number.format(leaders[0].lastTrophies)}</small>
        </>
      ) : (
        <details>
          <summary>{leaders.length} membros empatados</summary>
          {leaders.map(player => (
            <button key={player.tag} className="climb-link" onClick={() => onSelect(player.tag)}>
              {player.name} · {closing && "Fechamento: "}{number.format(player.firstTrophies)} → {closing && "Atual: "}{number.format(player.lastTrophies)}
            </button>
          ))}
        </details>
      )}
    </> : <span>{!climb?.firstAt ? (closing ? "Sem captura válida no último fechamento." : "Sem coletas de elenco no período.") :
      !climb.lastAt ? "Aguardando coleta de elenco após o fechamento." :
      climb.firstAt === climb.lastAt ? "Aguardando segunda leitura." :
      climb.compared === 0 ? "Nenhum membro com troféus nas duas coletas." : "Nenhuma subida no período."}</span>}
  </article>;
}

type RankingDisclosure = { rankingOpen: boolean; setRankingOpen: (open: boolean) => void };

function ClanRanking({ climb, selectedTag, onSelect, rankingOpen, setRankingOpen, ...controls }: {
  climb: ClanClimb; selectedTag: string; onSelect: (tag: string) => void;
} & RankingDisclosure & ClimbControls) {
  const closing = controls.reference === "CLOSING";
  let position = 0;
  let previous: number | null = null;
  return <details className="panel clan-ranking" open={rankingOpen} onToggle={e => setRankingOpen(e.currentTarget.open)}>
    <summary>Ranking de troféus do período · {climb.compared} membros</summary>
    <ClimbSelector {...controls} label="Referência do ranking" />
    {climb.compared > 0 ? <>
    <p>Ganho líquido entre as coletas de {dateTime(climb.firstAt!)} e {dateTime(climb.lastAt!)} (São Paulo).</p>
    <div className="table-scroll"><table>
      <thead><tr>{["Posição", "Membro", closing ? "Fechamento" : "Inicial", closing ? "Saldo atual" : "Final", "Variação"].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{climb.ranking.map((p, i) => {
        const gain = p.lastTrophies - p.firstTrophies;
        if (gain !== previous) position = i + 1;
        previous = gain;
        return <tr key={p.tag} aria-current={p.tag === selectedTag ? "true" : undefined}><td>{position}º</td>
          <th scope="row"><button className="climb-link" aria-label={`Ver trajetória de ${p.name}`} onClick={() => onSelect(p.tag)}>{p.name} ↗</button></th>
          <td>{number.format(p.firstTrophies)}</td><td>{number.format(p.lastTrophies)}</td><td>{signed(gain)}</td></tr>;
      })}</tbody>
    </table></div>
    </> : <p>Nenhum membro com duas leituras comparáveis nesta referência.</p>}
  </details>;
}

function TrophyHistory({ data, onSelect, controls, ...disclosure }: { data: History; onSelect: (tag: string) => void; controls: ClimbControls } & RankingDisclosure) {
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
      <div className="ladder-totals">
        {latest && peak ? <>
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
              Variação entre leituras
            </span>
            <strong>{delta}</strong>
            <small>
              {points.length === 1
                ? `Uma única leitura em ${dateTime(latest.capturedAt)}`
                : `De ${dateTime(points[0].capturedAt)} até ${dateTime(latest.capturedAt)} · ${points.length} leituras`}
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
        </> : (
        <Empty>Sem leituras de troféus deste membro no período.</Empty>
      )}
        <ClanClimbCard {...controls} climb={data.clanClimb} onSelect={onSelect} />
      </div>
      {data.clanClimb ? <ClanRanking {...controls} {...disclosure} selectedTag={data.tag} climb={data.clanClimb} onSelect={onSelect} /> : null}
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
        <Link to="/premiacoes/fantasma-lendario">Consultar premiação →</Link>
      </section>
    </>
  );
}

export function LadderHistory() {
  const [search] = useSearchParams();
  const [tag, setTag] = useState(search.get("tag") || "");
  const [period, setPeriod] = useState(
    search.has("from") && search.has("to") ? "custom" : "7",
  );
  const [from, setFrom] = useState(search.get("from") || "");
  const [to, setTo] = useState(search.get("to") || "");
  const params = new URLSearchParams({
    days: period === "custom" ? "7" : period,
  });
  const [reference, setReference] = useState<ClimbReference>("PERIOD");
  if (reference !== "PERIOD") params.set("climbReference", reference);
  if (tag) params.set("tag", tag);
  if (period === "custom" && from) params.set("from", from);
  if (period === "custom" && to) params.set("to", to);
  const q = useApi<History>("/ladder/timeline?" + params, 60000);
  const [rankingOpen, setRankingOpen] = useState(false);
  const [showRuns, setShowRuns] = useState(false);
  return (
    <div className="ladder-page">
      <div className="ladder-arena-stage" {...artInteraction}>
        <Heading title="Evolução da Ladder" eyebrow="TROFÉUS DOS MEMBROS" />
      </div>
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
      {search.get("week") &&
        tag === search.get("tag") &&
        period === "custom" &&
        from === search.get("from") &&
        to === search.get("to") && (
          <p className="callout">
            Trajetória da disputa de {date(search.get("week"))}.{" "}
            {q.data?.closings.some((c) => c.week === search.get("week"))
              ? "O losango dourado marca a captura do fechamento."
              : "Consulte as leituras disponíveis no período."}
          </p>
        )}
      <QueryState query={q}>
        {q.data && <TrophyHistory controls={{reference, period, onReference: setReference}} rankingOpen={rankingOpen} setRankingOpen={setRankingOpen} key={params.toString()} data={q.data} onSelect={setTag} />}
      </QueryState>
      <details
        className="panel ladder-monitor"
        onToggle={(e) => setShowRuns(e.currentTarget.open)}
      >
        <summary>
          <Activity aria-hidden="true" size={17} />
          Coletas diárias recentes
        </summary>
        {showRuns && <RecentRuns />}
      </details>
    </div>
  );
}

function RecentRuns() {
  const monitoring = useApi<Monitoring>("/ladder/monitoring");
  return (
    <QueryState query={monitoring}>
      {monitoring.data && (
        <>
          <p>
            {monitoring.data.enabled
              ? "Coleta habilitada"
              : "Coleta desabilitada"}{" "}
            · Próximo horário diário:{" "}
            {dateTime(monitoring.data.nextScheduledAt)} · Perfis pendentes hoje:{" "}
            {monitoring.data.missingPlayers.length}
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
  );
}
