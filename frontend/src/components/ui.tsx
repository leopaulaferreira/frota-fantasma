import { peakCapture } from "../lib/donationHistory";
import { warSample } from "../lib/dataContext";
import { useState, useRef, useId, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Info, RefreshCw, X } from "lucide-react";
import {
  dateTime,
  format,
  useApi,
  type Metric,
  type Page,
  type Player,
} from "../lib/api";
import { label } from "../lib/labels";
export function Heading({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  const path = useLocation().pathname;
  const section = path.split("/")[1];
  const portraits: Record<string, string> = {
    "": "clan-emblem",
    membros: "archer-queen",
    guerras: "skeleton-king",
    "guerra-da-temporada": "skeleton-king",
    premiacoes: "royal-ghost",
    anciao: "golden-knight",
    recomendacoes: "royal-ghost",
    comparar: "golden-knight",
    comparativo: "royal-ghost",
    doacoes: "mighty-miner",
    ladder: "legendary-arena",
    expulsoes: "skeleton-king",
    regras: "archer-queen",
    operacoes: "mighty-miner",
  };
  const portrait = portraits[section] || "clan-emblem";
  return (
    <header className="page-heading illustrated-heading page-masthead">
      <div className="heading-main">
        <div className="heading-copy">
          <div className="eyebrow">{eyebrow || "PAINEL DO CLÃ"}</div>
          <h1>{title}</h1>
        </div>
        <div className="heading-illustration" aria-hidden="true">
          <img
            className="heading-art"
            src={"/assets/royale/" + portrait + ".png"}
            alt=""
          />
        </div>
      </div>
      {children && (
        <div className="heading-actions" aria-label="Ações da página">
          {children}
        </div>
      )}
    </header>
  );
}
export function Empty({ children }: { children?: ReactNode }) {
  return (
    <div className="empty">
      <Info size={22} />
      <p>{children || "Ainda não há registros neste período."}</p>
    </div>
  );
}
export function QueryState({
  query,
  children,
}: {
  query: { isPending: boolean; error: Error | null; refetch: () => unknown };
  children: ReactNode;
}) {
  if (query.isPending)
    return (
      <div className="empty" role="status">
        Carregando registros…
      </div>
    );
  if (query.error)
    return (
      <div className="error" role="alert">
        <b>Consulta indisponível</b>
        <p>{query.error.message}</p>
        <button onClick={() => query.refetch()}>
          <RefreshCw size={16} /> Tentar novamente
        </button>
      </div>
    );
  return <>{children}</>;
}
export function Badge({ value }: { value: unknown }) {
  const s = String(value ?? "Dados insuficientes");
  return (
    <span
      className={
        "badge " +
        (s === "MANTER"
          ? "good"
          : s === "REVISAR"
            ? "bad"
            : s === "OBSERVAR"
              ? "warn"
              : "")
      }
    >
      {format(value)}
    </span>
  );
}
const originLabels: Record<string, string> = {
  DIRECT_API: "Informado pela API oficial",
  ROYALEAPI_IMPORT: "Histórico importado do RoyaleAPI (confirmado)",
  DERIVED: "Calculado com os registros disponíveis",
  SNAPSHOT_DERIVED: "Calculado com capturas históricas",
  UNAVAILABLE: "Informação indisponível",
};
const qualityLabels: Record<string, string> = {
  AVAILABLE: "Dados disponíveis",
  INSUFFICIENT_DATA: "Amostra insuficiente",
  INCOMPLETE: "Período incompleto",
  UNAVAILABLE: "Informação indisponível",
};
function readableReason(reason: string) {
  return reason
    .replace(/Capitão(?: da Guerra)?/g, "Mestre da Guerra")
    .replace(/decksUsed/g, "decks utilizados")
    .replace(/fame/g, "pontuação")
    .replace(/Numerador:/g, "Participações:")
    .replace(/denominador:/g, "base de comparação:");
}
export function MetricView({
  metric,
  name,
  compact = false,
  icon,
  context,
  consultLabel,
}: {
  metric?: Metric;
  name: string;
  compact?: boolean;
  icon?: string;
  context?: string;
  consultLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  if (!metric) return <span className="muted">Dados insuficientes</span>;
  const missing = metric.value === null || metric.value === undefined;
  const value =
    name === "Última atividade oficial" && !missing
      ? dateTime(String(metric.value))
      : missing && metric.quality === "UNAVAILABLE"
        ? "Indisponível"
        : format(metric.value);
  const donationPeak = !missing && metric.period?.basis.startsWith("WEEKLY_PEAK_COUNTER");
  const capturedAt = donationPeak ? peakCapture(metric) : null;
  const quality = metric.insufficientSample
    ? "Amostra insuficiente"
    : metric.quality === "UNAVAILABLE"
      ? "Indisponível"
      : metric.incompletePeriod
        ? "Período incompleto"
        : "Ver explicação";
  return (
    <>
      <div className={"metric " + (compact ? "compact" : "")}>
        <button
          type="button"
          className="metric-trigger"
          aria-haspopup="dialog"
          onClick={() => dialog.current?.showModal()}
        >
          {icon && (
            <img className="metric-icon" src={icon} alt="" loading="lazy" />
          )}
          <span className="metric-label">
            {name}
            <Info size={13} />
          </span>
          <strong
            className={
              typeof metric.value === "number" ? "metric-number" : "metric-text"
            }
          >
            {value}
          </strong>
          <span className="quality">{quality}</span>
          {context && <span className="quality">{context}</span>}
          {metric.period?.basis === "MEMBER_SNAPSHOT" && metric.period.to && (
            <span className="quality">Coleta: {dateTime(metric.period.to)}</span>
          )}
        </button>
      </div>
      {consultLabel && (
        <button type="button" className="award-consult" aria-haspopup="dialog" aria-label={consultLabel} onClick={() => dialog.current?.showModal()}>
          Consultar
        </button>
      )}
      {createPortal(
        <dialog
          ref={dialog}
          className="metric-dialog"
          aria-labelledby={id}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              const r = e.currentTarget.getBoundingClientRect();
              if (
                e.clientX < r.left ||
                e.clientX > r.right ||
                e.clientY < r.top ||
                e.clientY > r.bottom
              )
                e.currentTarget.close();
            }
          }}
        >
          <header className="metric-dialog-header">
            <div>
              <div className="eyebrow">ENTENDA O INDICADOR</div>
              <h2 id={id}>{name}</h2>
            </div>
            <button
              type="button"
              className="dialog-close"
              aria-label="Fechar explicação"
              autoFocus
              onClick={() => dialog.current?.close()}
            >
              <X size={20} />
            </button>
          </header>
          <div className="metric-dialog-body">
            <div className="metric-result">
              <strong
                className={
                  typeof metric.value === "number"
                    ? "metric-number"
                    : "metric-text"
                }
              >
                {value}
              </strong>
              <span className="badge">
                {qualityLabels[metric.quality] || metric.quality}
              </span>
            </div>
            {donationPeak && <section className="callout">
              <h3>Captura do maior contador</h3>
              {capturedAt ? <p><strong>{value} doações</strong> · <time dateTime={capturedAt}>{new Date(capturedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</time> (São Paulo)</p>
                : <p>Horário da captura indisponível na evidência deste resultado.</p>}
            </section>}
            <section>
              <h3>Como foi calculado</h3>
              <p>{readableReason(metric.reason)}</p>
            </section>
            <dl className="metric-context">
              <div>
                <dt>Fonte dos dados</dt>
                <dd>
                  {originLabels[metric.origin] || metric.origin}
                  {!!metric.sources?.length && (
                    <p>
                      Fontes utilizadas:{" "}
                      {metric.sources
                        .map((source) => originLabels[source] || source)
                        .join(" + ")}
                    </p>
                  )}
                </dd>
              </div>
              <div>
                <dt>Guerras consideradas</dt>
                <dd>{metric.warsConsidered}</dd>
              </div>
              <div>
                <dt>Início do período analisado</dt>
                <dd>{dateTime(metric.period?.from)}</dd>
              </div>
              <div>
                <dt>Fim do período analisado</dt>
                <dd>{dateTime(metric.period?.to)}</dd>
              </div>
            </dl>
            {(metric.insufficientSample || metric.incompletePeriod) && (
              <div className="metric-limitations">
                <h3>Limitações desta análise</h3>
                {metric.insufficientSample && (
                  <p>
                    A amostra ainda é insuficiente. O valor descreve apenas os
                    registros observados.
                  </p>
                )}
                {metric.incompletePeriod && (
                  <p>
                    O período está incompleto. O resultado pode representar
                    apenas parte da atividade.
                  </p>
                )}
              </div>
            )}
            <details className="metric-technical">
              <summary>
                Consultar dados técnicos e registros utilizados{" "}
                <span>{metric.dataUsed?.length || 0} registros</span>
              </summary>
              <dl>
                <dt>Origem</dt>
                <dd>{metric.origin}</dd>
                <dt>Qualidade</dt>
                <dd>{metric.quality}</dd>
                <dt>Base temporal original</dt>
                <dd>{metric.period?.basis || "Não informada"}</dd>
                <dt>Descrição original da fórmula</dt>
                <dd>{metric.reason}</dd>
              </dl>
              <h3>Dados utilizados</h3>
              {metric.dataUsed?.length ? (
                <ul>
                  {metric.dataUsed.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              ) : (
                <p>
                  Nenhum registro informado pelo backend para este indicador.
                </p>
              )}
            </details>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
export function Metrics({
  metrics,
  keys,
}: {
  metrics: Record<string, Metric>;
  keys?: string[];
}) {
  return (
    <div className="metrics">
      {(keys || Object.keys(metrics))
        .filter((k) => metrics[k])
        .map((k) => (
          <MetricView
            key={k}
            name={label(k)}
            context={k === "recentAverage" ? warSample(metrics[k].warsConsidered) : k === "weeklyDonations" ? "Doações observadas · não é o contador do jogo" : undefined}
            metric={metrics[k]}
            icon={
              "/assets/royale/" +
              (/donation/i.test(k)
                ? "cards-token"
                : /points|average|score|troph/i.test(k)
                  ? "crown-emblem"
                  : /war|deck|participation/i.test(k)
                    ? "war-emblem"
                    : "clan-emblem") +
              ".png"
            }
          />
        ))}
    </div>
  );
}
export function Person({
  player,
  week,
}: {
  player: Pick<Player, "name" | "tag">;
  week?: string;
}) {
  return (
    <Link
      className="person"
      to={
        "/membros/" +
        encodeURIComponent(player.tag) +
        (week ? "?week=" + week : "")
      }
    >
      <span className="avatar">{player.name.slice(0, 2).toUpperCase()}</span>
      <span>
        <b>{player.name}</b>
        <small>{player.tag}</small>
      </span>
    </Link>
  );
}
type PagedProps<T> = {
  path: string;
  render: (items: T[]) => ReactNode;
  empty?: string;
  refetchInterval?: number;
};
export function Paged<T>(props: PagedProps<T>) {
  return <PagedContent key={props.path} {...props} />;
}
function PagedContent<T>({
  path,
  render,
  empty,
  refetchInterval,
}: PagedProps<T>) {
  const [page, setPage] = useState(0);
  const q = useApi<Page<T>>(
    path + (path.includes("?") ? "&" : "?") + "page=" + page + "&size=20",
    refetchInterval,
  );
  return (
    <QueryState query={q}>
      {q.data &&
        (q.data.items.length ? render(q.data.items) : <Empty>{empty}</Empty>)}
      {q.data && q.data.totalElements > 0 && (
        <div className="pagination">
          <span>
            {q.data.totalElements} registros · página {page + 1} de{" "}
            {Math.ceil(q.data.totalElements / 20)}
          </span>
          <button
            aria-label="Página anterior"
            disabled={!page}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            aria-label="Próxima página"
            disabled={(page + 1) * 20 >= q.data.totalElements}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </QueryState>
  );
}
export function Table({
  headers,
  children,
}: {
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="table-scroll analytics-table">
      <table>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th scope="col" key={i}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
