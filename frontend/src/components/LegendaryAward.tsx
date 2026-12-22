import { useState, useRef, useId, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAdmin } from "../lib/auth";
import { api, date, format, useApi } from "../lib/api";
import { Badge, Heading, QueryState } from "./ui";
import { art, artInteraction } from "./royale";

export type LegendaryCandidate = {
  position: number | null;
  tag: string;
  name: string;
  previousTrophies: number | null;
  trophies: number | null;
  netChange: number | null;
  previousRecord: number | null;
  record: number | null;
  improvement: number | null;
  warMedals: number | null;
  decksUsed: number | null;
  eligible: boolean;
  reasons: string[];
  capturedAt: string | null;
  apiBestTrophies: number | null;
};
export type LegendaryOverview = {
  enabled: boolean;
  official: boolean;
  recordSource: "OBSERVED" | "OFFICIAL_API" | "WEEKLY_CLOSING";
  recordEra: string;
  nextCollectionAt: string;
  weeks: string[];
  page: number;
  totalWeeks: number;
  result: null | {
    cycle: {
      week: string;
      closesAt: string;
      deadline: string;
      finalizedAt: string | null;
      status: string;
      recordSource: "OBSERVED" | "OFFICIAL_API" | "WEEKLY_CLOSING";
      recordEra: string;
      official: boolean;
      winnerTag: string | null;
    };
    candidates: LegendaryCandidate[];
    notice: string;
  };
};
const value = (n: number | null) => (n === null ? "—" : format(n));
const delta = (n: number | null) =>
  n === null ? "—" : (n > 0 ? "+" : "") + format(n);
const saoPaulo = (s: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(s));
const statuses: Record<string, string> = {
  COLLECTING: "Apuração em andamento",
  AWAITING_WAR: "Aguardando guerra oficial",
  COMPLETE: "Ciclo concluído",
  INCOMPLETE: "Dados incompletos",
  MISSED: "Coleta não realizada",
};

export function cycleMessage(result: LegendaryOverview["result"] | undefined) {
  if (!result) return "Aguardando dados para comparação";
  switch (result.cycle.status) {
    case "AWAITING_WAR":
      return "Troféus do fechamento registrados. Aguardando confirmação de medalhas e decks.";
    case "COLLECTING":
      return "Apuração em andamento. Aguardando as capturas do ciclo.";
    case "MISSED":
      return "Semana sem captura válida. Sem vencedor neste ciclo.";
    case "INCOMPLETE":
      return "Dados insuficientes para confirmar o resultado. Sem vencedor neste ciclo.";
    default:
      return result.candidates.length &&
        result.candidates.every((c) => c.previousRecord === null)
        ? "Base registrada para a próxima disputa."
        : "Sem vencedor neste ciclo.";
  }
}

function WinnerSummary({
  winner,
  result,
  allowCopy,
}: {
  allowCopy: boolean;
  winner: LegendaryCandidate;
  result: NonNullable<LegendaryOverview["result"]>;
}) {
  const tied = result.candidates.filter(
    (c) =>
      c.eligible &&
      c.tag !== winner.tag &&
      c.improvement === winner.improvement,
  );
  let decision = "";
  if (tied.some((c) => c.warMedals === winner.warMedals))
    decision = "Com superação e medalhas iguais, a ordem das tags decidiu.";
  else if (tied.length) decision = "O desempate foi pelas medalhas de guerra.";
  return <LegendaryWinnerSummary winner={winner} week={result.cycle.week} official={result.cycle.official}
    allowCopy={allowCopy} decision={decision} />;
}

export function LegendaryWinnerSummary({ winner, week, official, allowCopy, decision = "" }: {
  winner: LegendaryCandidate; week: string; official: boolean; allowCopy: boolean; decision?: string;
}) {
  const [copied, setCopied] = useState("");
  const text = `Fantasma Lendário · ${official ? "Oficial" : "Experimental"} · ${date(week)}. ${winner.name} fechou com ${value(winner.trophies)} troféus. Superou o recorde anterior de ${value(winner.previousRecord)} em ${value(winner.improvement)}, fez ${value(winner.warMedals)} medalhas e usou ${value(winner.decksUsed)} decks.`;
  return (
    <div className="legendary-verdict">
      <p>
        {text} {decision}
      </p>
      {allowCopy && <>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(
              [text, decision].filter(Boolean).join(" "),
            );
            setCopied("Resumo copiado.");
          } catch {
            setCopied("Selecione o resumo acima para copiar.");
          }
        }}
      >
        Copiar resumo
      </button>
      <small role="status">{copied}</small>
      </>}
    </div>
  );
}

export function LegendaryCard({ data, showConsult = false, allowCopy = false }: { data?: LegendaryOverview; showConsult?: boolean; allowCopy?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const result = data?.result;
  const cycle = result?.cycle;
  const winner = result?.candidates.find((c) => c.tag === cycle?.winnerTag);
  const source = cycle?.recordSource ?? data?.recordSource;
  return (
    <article
      className="royale-award award-03 legendary-card"
      {...artInteraction}
    >
      {showConsult && (
        <Link className="award-consult" to="/premiacoes/fantasma-lendario" aria-label="Consultar apuração do Fantasma Lendário">
          Consultar
        </Link>
      )}
      <div className="award-stage" aria-hidden="true">
        <div className="art-light" />
        <span className="award-number">04</span>
        <img className="award-character" src={art("royal-ghost")} alt="" />
        <img className="award-badge" src={art("traditional-star-05")} alt="" />
      </div>
      <div className="award-content">
        <small className="eyebrow">
          {(cycle?.official ?? data?.official)
            ? "RESULTADO OFICIAL"
            : "RESULTADO EXPERIMENTAL"}
        </small>
        <div className="award-title-row">
          <h3>Fantasma Lendário</h3>
          <button
            type="button"
            className="award-info"
            aria-label="Informações sobre Fantasma Lendário"
            aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}
          >
            <Info size={15} />
          </button>
        </div>
        <small className="muted">
          {source === "OFFICIAL_API"
            ? "Recorde oficial da Ladder"
            : source === "WEEKLY_CLOSING"
              ? "Recorde dos fechamentos semanais"
              : "Recorde observado da Ladder"}
          {cycle ? " · " + date(cycle.week) : ""}
        </small>
        {!cycle && data?.enabled && <p>Próxima apuração · {saoPaulo(data.nextCollectionAt)} (São Paulo)</p>}
        {winner ? (
          <>
            <Link
              className="award-winner"
              to={"/membros/" + encodeURIComponent(winner.tag)}
            >
              {winner.name}
            </Link>
            <dl className="legendary-metrics">
              <div>
                <dt>Recorde anterior da Ladder</dt>
                <dd>{value(winner.previousRecord)}</dd>
              </div>
              <div>
                <dt>Novo recorde da Ladder</dt>
                <dd>{value(winner.record)}</dd>
              </div>
              <div>
                <dt>Superação do recorde</dt>
                <dd>{delta(winner.improvement)}</dd>
              </div>
              <div>
                <dt>Troféus no fechamento</dt>
                <dd>{value(winner.trophies)}</dd>
              </div>
              <div>
                <dt>Medalhas de guerra</dt>
                <dd>{value(winner.warMedals)}</dd>
              </div>
              <div>
                <dt>Decks utilizados</dt>
                <dd>{value(winner.decksUsed)} / 16</dd>
              </div>
            </dl>
            <WinnerSummary allowCopy={allowCopy} key={cycle!.week} winner={winner} result={result!} />
          </>
        ) : (
          <p className="muted">{cycleMessage(result)}</p>
        )}
      </div>
      {createPortal(
        <dialog ref={dialog} className="metric-dialog" aria-labelledby={id}>
          <header className="metric-dialog-header">
            <h2 id={id}>Fantasma Lendário</h2>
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
            <p>
              Maior superação do recorde pessoal de troféus da Ladder + meta de
              guerra.
            </p>
            <h3>
              {source === "OFFICIAL_API"
                ? "Recorde informado pela API oficial"
                : source === "WEEKLY_CLOSING"
                  ? "Recorde dos fechamentos semanais"
                  : "Recorde observado pelo sistema"}
            </h3>
            <p>
              {source === "OFFICIAL_API"
                ? "A comparação usa o recorde da Ladder informado nos perfis oficiais, na versão validada para este ciclo."
                : source === "WEEKLY_CLOSING"
                  ? "Usamos os troféus do último elenco coletado até o fechamento semanal e comparamos com o maior fechamento anterior desta versão. Se o recorde era 10.000 e o membro fechou com 10.100, a superação é de 100, mesmo que ele tenha chegado a 10.498 durante a semana."
                  : "Usamos o maior número de troféus da Ladder observado pelo Frota Analytics nesta versão do acompanhamento. Esse valor não representa necessariamente o recorde histórico oficial da conta."}
            </p>
            <p>
              A superação compara recordes. Perder troféus e recuperar o valor
              anterior não gera pontos. A evolução líquida aparece somente para
              acompanhamento.
            </p>
            <p>
              Para concorrer, é preciso obter pelo menos 1.600 medalhas, usar
              exatamente 16 decks, cumprir um ciclo completo no clã e superar o
              recorde com uma base anterior válida. O líder fica fora da
              disputa. Desempate por medalhas de guerra e depois por tag.
            </p>
            <p>
              O mesmo membro pode vencer em semanas consecutivas. Esta categoria
              é independente dos três títulos tradicionais.
            </p>
            <p>
              {result?.notice ||
                "A primeira coleta estabelece a base de comparação. Ainda não há vencedor."}
            </p>
            {data?.recordSource === "WEEKLY_CLOSING" && (
              <p>
                A disputa fecha na virada de domingo para segunda, à meia-noite
                de São Paulo.
              </p>
            )}
            {cycle && (
              <p>Encerramento em {saoPaulo(cycle.closesAt)} (São Paulo).</p>
            )}
            <p>
              {data?.enabled
                ? `Apuração na segunda às 06h de São Paulo. Próxima apuração em ${saoPaulo(data!.nextCollectionAt)}.`
                : "Coleta automática desativada."}
            </p>
            {!result && !data?.official && (
              <p>
                Em fase experimental, os resultados não entram nas mensagens
                oficiais de premiação.
              </p>
            )}
          </div>
        </dialog>,
        document.body,
      )}
    </article>
  );
}

export function LegendaryHighlight() {
  const q = useApi<LegendaryOverview>("/legendary-awards?page=0", 60000);
  return (
    <QueryState query={q}>
      <LegendaryCard data={q.data} />
    </QueryState>
  );
}

type RosterReceipt = {
  week: string;
  windowOpen: boolean;
  capturedAt: string | null;
  members: number;
  valid: boolean;
};

function ClosingRoster() {
  const path = "/legendary-awards/roster";
  const client = useQueryClient();
  const status = useApi<RosterReceipt>(path, 60000);
  const capture = useMutation({
    mutationFn: () => api<RosterReceipt>(path, {}),
    onSuccess: (receipt) => client.setQueryData([path], receipt),
  });
  const receipt = status.data;
  return (
    <section aria-label="Captura semanal do elenco">
      <h3>Elenco para o fechamento</h3>
      <p>
        Domingo, das 22h à meia-noite de São Paulo. Uma coleta automática válida
        já atende ao fechamento.
      </p>
      <button
        disabled={!receipt?.windowOpen || receipt.valid || capture.isPending}
        onClick={() => capture.mutate()}
      >
        {capture.isPending ? "Capturando elenco…" : "Capturar elenco agora"}
      </button>
      <p role="status">
        {receipt?.capturedAt
          ? `Captura de ${saoPaulo(receipt.capturedAt)} (São Paulo) · ${receipt.members} membros registrados · ${receipt.valid ? "Válida" : "Inválida"} para o fechamento de ${date(receipt.week)}.`
          : receipt &&
            (Date.now() >= Date.parse(receipt.week + "T00:00:00-03:00")
              ? `Janela encerrada sem captura para o fechamento de ${date(receipt.week)}.`
              : `Aguardando captura para o fechamento de ${date(receipt.week)}.`)}
      </p>
      {receipt?.valid && receipt.windowOpen && (
        <p>
          Você já pode desligar o computador. A apuração retoma quando o backend
          iniciar após as 06h de segunda.
        </p>
      )}
      {(capture.error || status.error) && (
        <p role="alert">{(capture.error || status.error)?.message}</p>
      )}
    </section>
  );
}

export function trajectory(member: LegendaryCandidate, week: string) {
  const monday = Date.parse(week + "T00:00:00Z");
  const day = (offset: number) =>
    new Date(monday + offset * 86400000).toISOString().slice(0, 10);
  const captureDay =
    member.capturedAt &&
    new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(
      new Date(member.capturedAt),
    );
  const params = new URLSearchParams({
    tag: member.tag,
    from: day(-7),
    to: captureDay && captureDay >= week ? captureDay : day(-1),
    week,
  });
  return "/ladder?" + params;
}

function Classification({
  result,
}: {
  result: NonNullable<LegendaryOverview["result"]>;
}) {
  const { cycle, candidates } = result;
  const ranked = candidates.filter((c) => c.eligible);
  const final = cycle.status === "COMPLETE";
  const members = final
    ? candidates.filter((c) => !c.eligible)
    : [...candidates].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  function reasons(c: LegendaryCandidate) {
    return c.reasons
      .map((reason) => {
        if (reason.includes("16 decks") && c.decksUsed !== null)
          return `${c.decksUsed} decks usados (exigidos 16)`;
        if (reason.includes("1.600 medalhas") && c.warMedals !== null)
          return `${value(c.warMedals)} de 1.600 medalhas`;
        if (
          reason === "Sem superação positiva do recorde" &&
          c.previousRecord !== null &&
          c.trophies !== null
        )
          return `Fechamento de ${value(c.trophies)} · recorde anterior de ${value(c.previousRecord)}`;
        return reason;
      })
      .join(" · ");
  }
  return (
    <section className="panel legendary-classification">
      <h3>Classificação da semana</h3>
      {final && ranked.length > 0 ? (
        <div
          className="table-scroll"
          role="region"
          aria-label="Acompanhamento do Fantasma Lendário"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                {[
                  "Posição",
                  "Membro",
                  "Superação",
                  "Recorde anterior",
                  "Fechamento",
                  "Evolução líquida",
                  "Medalhas",
                  "Decks",
                  "Histórico",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ranked.map((c) => (
                <tr key={c.tag}>
                  <td>{c.position}º</td>
                  <th scope="row">
                    <Link to={"/membros/" + encodeURIComponent(c.tag)}>
                      {c.name}
                    </Link>
                  </th>
                  <td>
                    <strong>{delta(c.improvement)}</strong>
                  </td>
                  <td>{value(c.previousRecord)}</td>
                  <td>{value(c.trophies)}</td>
                  <td>{delta(c.netChange)}</td>
                  <td>{value(c.warMedals)}</td>
                  <td>{value(c.decksUsed)}</td>
                  <td>
                    <Link to={trajectory(c, cycle.week)}>Ver trajetória</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>{cycleMessage(result)}</p>
      )}
      {members.length > 0 && (
        <details key={cycle.week + cycle.status} open={!final}>
          <summary>
            {final ? "Fora da classificação" : "Situação dos membros"} (
            {members.length})
          </summary>
          <ul>
            {members.map((c) => (
              <li key={c.tag}>
                <strong>{c.name}</strong>
                <span>{c.eligible ? "Critérios atendidos" : reasons(c)}</span>
                {!final && <small>Fechamento: {value(c.trophies)} · Superação: {delta(c.improvement)} · Medalhas: {value(c.warMedals)} · Decks: {value(c.decksUsed)}</small>}
                <Link to={trajectory(c, cycle.week)}>Ver trajetória</Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function LegendaryAward({ highlights }: { highlights?: ReactNode }) {
  const admin = useAdmin();
  const [search] = useSearchParams();
  const [week, setWeek] = useState(highlights ? "" : search.get("week") || "");
  const [page, setPage] = useState(0);
  const q = useApi<LegendaryOverview>(
    `/legendary-awards?page=${page}${week ? "&week=" + week : ""}`,
    60000,
  );
  const data = q.data;
  const result = data?.result;
  const cycle = result?.cycle;
  const rosterAt =
    cycle?.recordSource === "WEEKLY_CLOSING"
      ? result?.candidates.find((member) => member.capturedAt)?.capturedAt
      : null;
  if (highlights) {
    return (
      <section className="legendary-section" aria-label="Fantasma Lendário">
        <div className="awards awards-four">
          {highlights}
          <QueryState query={q}>
            <LegendaryCard data={data} showConsult />
          </QueryState>
        </div>
      </section>
    );
  }
  return (
    <section className="legendary-section" aria-label="Fantasma Lendário">
      <div className="legendary-focus">
        <QueryState query={q}>
          <LegendaryCard data={data} allowCopy />
        </QueryState>
      </div>
      <h2>Apuração do Fantasma Lendário</h2>
      <QueryState query={q}>
        {data && (
          <>
            {admin && data.recordSource === "WEEKLY_CLOSING" && (
              <ClosingRoster />
            )}
            <div className="toolbar">
              <Badge
                value={
                  (cycle?.official ?? data.official)
                    ? "Oficial"
                    : "Experimental"
                }
              />
              {cycle && (
                <Badge value={statuses[cycle.status] || cycle.status} />
              )}
              {data.weeks.length > 0 && (
                <>
                  <label htmlFor="legendary-week">Encerramento do ciclo</label>
                  <select
                    id="legendary-week"
                    value={week || cycle?.week || ""}
                    onChange={(e) => setWeek(e.target.value)}
                  >
                    {week && !data.weeks.includes(week) && <option value={week}>{date(week)}</option>}
                    {data.weeks.map((w) => (
                      <option key={w} value={w}>
                        {date(w)}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {(page > 0 || data.totalWeeks > 52) && (
                <>
                  <button
                    disabled={page === 0}
                    onClick={() => {
                      setPage(page - 1);
                      setWeek("");
                    }}
                  >
                    Semanas recentes
                  </button>
                  <button
                    disabled={(page + 1) * 52 >= data.totalWeeks}
                    onClick={() => {
                      setPage(page + 1);
                      setWeek("");
                    }}
                  >
                    Semanas anteriores
                  </button>
                </>
              )}
            </div>
            {rosterAt && cycle && (
              <p>
                Troféus registrados em {saoPaulo(rosterAt)} (São Paulo).
                {Date.parse(cycle.closesAt) - Date.parse(rosterAt) >
                  60 * 60 * 1000 &&
                  " Coleta atrasada em relação ao corte (mais de uma hora)."}
              </p>
            )}
            {cycle?.recordSource === "WEEKLY_CLOSING" &&
              cycle.status === "MISSED" && (
                <p>
                  Sem coleta válida de troféus nas duas horas anteriores ao
                  corte.
                </p>
              )}
            {result ? <Classification result={result} /> : (
              <section className="panel legendary-classification">
                <h3>Classificação da semana</h3>
                <p>A primeira apuração registra a base de troféus de cada membro. A classificação começa quando houver dois fechamentos semanais consecutivos válidos e a guerra estiver confirmada.</p>
                {data.enabled && <p>Próxima apuração prevista para {saoPaulo(data.nextCollectionAt)} (São Paulo).</p>}
              </section>
            )}
          </>
        )}
      </QueryState>
    </section>
  );
}

export function LegendaryManagement() {
  return (
    <>
      <Link to="/premiacoes">← Premiações</Link>
      <Heading eyebrow="PREMIAÇÕES" title="Fantasma Lendário" />
      <LegendaryAward />
    </>
  );
}
