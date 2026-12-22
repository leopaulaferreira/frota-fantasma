import { useEffect, useId, useRef, useState } from "react";
import { TrendingUp, Mountain, CalendarDays, Activity } from "lucide-react";
import { artInteraction } from "../components/royale";
import { Link, useSearchParams } from "react-router-dom";
import { ClosingWinnerCard, LadderRankingTable, type Climber, type IncompleteClimb, type EligibilityFilter } from "./LadderRanking";
import { mondayOf, shiftWeek } from "../lib/weeks";
import { Heading, QueryState, Empty } from "../components/ui";
import { useApi, date } from "../lib/api";

type Point = { capturedAt: string; trophies: number; source: string };
type Closing = Point & { week: string; era: string };
type ClanClimb = {
  firstAt: string | null;
  lastAt: string | null;
  compared: number;
  leaders: Climber[];
  ranking: Climber[];
  unranked?: IncompleteClimb[];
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

type ClimbReference = "CLOSING" | "WEEK" | "TWO_WEEKS" | "THIRTY_DAYS" | "PERIOD";
const periodOptions: { value: ClimbReference; label: string }[] = [
  {value: "CLOSING", label: "Total"},
  {value: "WEEK", label: "7 dias"},
  {value: "TWO_WEEKS", label: "14 dias"},
  {value: "THIRTY_DAYS", label: "30 dias"},
  {value: "PERIOD", label: "Semana da disputa"},
];

function ClanClimbCard({ climb, onSelect, closing }: { climb?: ClanClimb; onSelect: (tag: string) => void; closing: boolean }) {
  const leaders = climb?.leaders ?? [];
  return <article className="panel">
    <span className="ladder-stat-label"><TrendingUp size={19} aria-hidden="true" />Maior subida do clã</span>
    {leaders.length ? <>
      <strong>{signed(leaders[0].lastTrophies - leaders[0].firstTrophies)} troféus</strong>
      {leaders.length === 1 ? (
        <div className="climb-member">
          <button className="climb-link" onClick={() => onSelect(leaders[0].tag)} aria-label={`Ver trajetória de ${leaders[0].name}`}>{leaders[0].name} ↗</button>
          <small>{closing && "Fechamento: "}{number.format(leaders[0].firstTrophies)} → {closing && "Atual: "}{number.format(leaders[0].lastTrophies)}</small>
        </div>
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

type RankingDisclosure = EligibilityFilter & { periodLabel: string; live: boolean; setLive: (live: boolean) => void; week: string; historical: boolean; rankingOpen: boolean; setRankingOpen: (open: boolean) => void };

function ClanRanking({ climb, selectedTag, onSelect, rankingOpen, setRankingOpen, closing, week, historical, live, setLive, periodLabel, onlyEligible, setOnlyEligible }: {
  climb: ClanClimb; selectedTag: string; onSelect: (tag: string) => void;
  closing: boolean;
} & RankingDisclosure) {
  const unranked = climb.unranked ?? [];
  const total = climb.compared + unranked.length;
  return <details className="panel clan-ranking" open={rankingOpen} onToggle={e => setRankingOpen(e.currentTarget.open)}>
    <summary>{live && !historical ? `Ranking de troféus do período · ${periodLabel} · ${total} membros` : "Classificação do Fantasma Lendário"}</summary>
    {live && !historical && <>
    {climb.firstAt && climb.lastAt && climb.firstAt !== climb.lastAt && <p>Ganho líquido entre as coletas de {dateTime(climb.firstAt)} e {dateTime(climb.lastAt)} (São Paulo).</p>}
    {unranked.length > 0 && <p className="muted">{climb.compared} com variação calculada · {unranked.length} sem duas leituras comparáveis.</p>}
    {total === 0 && <p>Nenhum membro observado neste período.</p>}
    </>}
    {rankingOpen && <LadderRankingTable rows={climb.ranking} unranked={unranked} selectedTag={selectedTag} onSelect={onSelect}
      closing={closing} week={week} historical={historical} live={live} setLive={setLive} onlyEligible={onlyEligible} setOnlyEligible={setOnlyEligible} />}
  </details>;
}

function TrophyHistory({ data, onSelect, closingMode, ...disclosure }: { data: History; onSelect: (tag: string) => void; closingMode: boolean } & RankingDisclosure) {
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
  const baseline = closingMode
    ? data.closings.find(c => c.source === "WEEKLY_CLOSING" && c.capturedAt === data.clanClimb?.firstAt)
    : points[0];
  const delta = latest && baseline && latest.capturedAt !== baseline.capturedAt
    ? signed(latest.trophies - baseline.trophies)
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
              {closingMode ? "Saldo desde o fechamento" : "Variação entre leituras"}
            </span>
            <strong>{delta}</strong>
            <small>
              {closingMode && !baseline ? "Sem fechamento válido para este membro." : points.length === 1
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
        {disclosure.live && !disclosure.historical
          ? <ClanClimbCard closing={closingMode} climb={data.clanClimb} onSelect={onSelect} />
          : <ClosingWinnerCard week={disclosure.historical ? disclosure.week : undefined}/>}
      </div>
      {data.clanClimb ? <ClanRanking closing={closingMode} {...disclosure} selectedTag={data.tag} climb={data.clanClimb} onSelect={onSelect} /> : null}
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
  return <LadderView key={search.toString()} search={search}/>;
}

function LadderView({ search }: { search: URLSearchParams }) {
  const [tag, setTag] = useState(search.get("tag") || "");
  const historical = search.has("from") && search.has("to");
  const [reference, setReference] = useState<ClimbReference>(historical ? "PERIOD" : "CLOSING");
  const [from, setFrom] = useState(search.get("from") || "");
  const [to, setTo] = useState(search.get("to") || "");
  const days = reference === "TWO_WEEKS" ? "14" : reference === "THIRTY_DAYS" ? "30" : "7";
  const params = new URLSearchParams({days, climbReference: reference});
  if (reference === "CLOSING") params.set("sinceClosing", "true");
  if (tag) params.set("tag", tag);
  if (reference === "PERIOD" && from) params.set("from", from);
  if (reference === "PERIOD" && to) params.set("to", to);
  const q = useApi<History>("/ladder/timeline?" + params, 60000);
  const [live, setLive] = useState(false);
  const [onlyEligible, setOnlyEligible] = useState(false);
  const [rankingOpen, setRankingOpen] = useState(!historical);
  const disputeMonday = reference === "PERIOD" ? mondayOf(to) : "";
  const isDispute = Boolean(disputeMonday);
  const rankingEnd = q.data ? calendar.format(new Date(q.data.end)) : "";
  const awardWeek = isDispute
    ? (to === search.get("to") && search.get("week")) || shiftWeek(disputeMonday, 1)
    : mondayOf(rankingEnd);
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
        <fieldset className="ladder-period">
          <legend>Período</legend>
          <div className="ladder-period-options">
            {periodOptions.filter(option => historical || option.value !== "PERIOD").map(option => (
              <button key={option.value} type="button" aria-pressed={reference === option.value}
                onClick={() => { setReference(option.value); setLive(option.value !== "PERIOD"); setRankingOpen(true); }}>{option.label}</button>
            ))}
          </div>
        </fieldset>
        {reference === "PERIOD" && (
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
        reference === "PERIOD" &&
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
        {q.data && <TrophyHistory onlyEligible={onlyEligible} setOnlyEligible={setOnlyEligible} periodLabel={periodOptions.find(o => o.value === reference)!.label} live={live} setLive={setLive} week={awardWeek} historical={isDispute} closingMode={reference === "CLOSING"} rankingOpen={rankingOpen} setRankingOpen={setRankingOpen} key={params.toString()} data={q.data} onSelect={setTag} />}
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
