import { ImmortalCard, ImmortalHistoryCard, type ImmortalHistoryEntry } from "../components/ImmortalSeason";
import { useRecommendationFilters } from "../lib/recommendationFilters";
import { twoClosedBelow, type WeeklyReviewReport } from "../lib/weeklyReview";
import { mondayOf } from "../lib/weeks";
import { TraditionalAwardSummary } from "../components/TraditionalAwardSummary";
import { LegendaryHistoryCard, type LegendaryHistoryEntry } from "../components/LegendaryHistory";
import { LegendaryAward } from "../components/LegendaryAward";
import { ElderProspects } from "../components/ElderProspects";
import { useAdmin } from "../lib/auth";
import { weeklyAwardPath } from "../lib/weeklyAward";
import { AwardCard } from "../components/royale";
import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  useApi,
  date,
  type Report,
  type Evaluation,
  type Award,
} from "../lib/api";
import { WarHistory, Donations } from "./Players";
import { title } from "../lib/labels";
import {
  Heading,
  QueryState,
  Metrics,
  MetricView,
  Badge,
  Person,
  Paged,
} from "../components/ui";
export function Recommendations() {
  const { id } = useParams();
  return id ? <EvaluationDetail id={id} /> : <RecommendationList />;
}
function RecommendationList() {
  const { params, update } = useRecommendationFilters();
  const week = mondayOf(params.get("week") || "");
  const q = useApi<Report>("/analytics" + (week ? "?week=" + week : ""), 60000);
  const requested = params.get("tipo");
  const analysis =
    requested === "acompanhamento" || requested === "avaliacoes"
      ? requested
      : "candidatos";
  return (
    <>
      <Heading eyebrow="AVALIAÇÃO DOS MEMBROS" title="Recomendações" />
      <p className="lede">
        Consulte candidatos a Ancião, membros em acompanhamento e avaliações
        registradas.
      </p>
      <div className="toolbar analysis-switcher">
        <label htmlFor="analysis-type">Tipo de análise</label>
        <select
          id="analysis-type"
          value={analysis}
          onChange={(event) => {
            update({ tipo: event.target.value });
          }}
        >
          <option value="candidatos">Candidatos a Ancião</option>
          <option value="acompanhamento">Membros para acompanhar</option>
          <option value="avaliacoes">Avaliações registradas</option>
        </select>
        {analysis !== "avaliacoes" && (
          <label>
            Semana da análise
            <input
              type="date"
              value={week || q.data?.week || ""}
              onChange={(e) =>
                update({ week: mondayOf(e.target.value) || null })
              }
            />
          </label>
        )}
      </div>
      {analysis !== "avaliacoes" && (
        <QueryState query={q}>
          {q.data && (
            <>
              {analysis === "candidatos" ? (
                <ElderProspects report={q.data} />
              ) : (
                <FollowUp report={q.data} />
              )}
            </>
          )}
        </QueryState>
      )}
      {analysis === "avaliacoes" && <RegisteredEvaluations />}
    </>
  );
}
const reasons = {
  WAR: "Guerra",
  ACTIVITY: "Atividade",
  INSUFFICIENT_DATA: "Dados insuficientes",
} as const;
function FollowUp({ report }: { report: Report }) {
  const admin = useAdmin();
  const { params, update } = useRecommendationFilters();
  const status = params.get("situacao") || "";
  const reason = params.get("motivo") || "";
  const search = params.get("busca") || "";
  const reviewPath = "/leadership/weekly-review?week=" + report.week;
  const review = useQuery({
    queryKey: [reviewPath],
    queryFn: () => api<WeeklyReviewReport>(reviewPath),
    enabled: admin,
    staleTime: 60000,
  });
  const recurring = new Map(
    (admin ? (review.data?.members ?? []) : [])
      .filter((member) => twoClosedBelow(member, review.data!.pointsTarget))
      .map((member) => [member.tag, member.participation!]),
  );
  const flagged = report.players.filter(
    (p) =>
      p.currentMember &&
      ["OBSERVAR", "REVISAR"].includes(String(p.operationalStatus.value)),
  );
  const rows = flagged.filter(
    (p) =>
      (!status || p.operationalStatus.value === status) &&
      (!reason || p.followUpReasons?.some((key) => key === reason)) &&
      (p.name + p.tag)
        .toLocaleLowerCase("pt-BR")
        .includes(search.trim().toLocaleLowerCase("pt-BR")),
  );
  return (
    <section>
      <h2>Membros para acompanhar</h2>
      <div className="toolbar">
        <label>
          Buscar membro
          <input
            placeholder="Nome ou tag…"
            value={search}
            onChange={(e) => update({ busca: e.target.value || null })}
          />
        </label>
        <label>
          Situação
          <select
            value={status}
            onChange={(e) => update({ situacao: e.target.value || null })}
          >
            <option value="">Todas as situações</option>
            <option value="OBSERVAR">Observar</option>
            <option value="REVISAR">Revisar</option>
          </select>
        </label>
        <label>
          Motivo
          <select
            value={reason}
            onChange={(e) => update({ motivo: e.target.value || null })}
          >
            <option value="">Todos os motivos</option>
            {Object.entries(reasons).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={() => update({ busca: null, situacao: null, motivo: null })}
        >
          Limpar filtros
        </button>
      </div>
      <p role="status">
        {rows.length} de {flagged.length} membros sinalizados
      </p>
      {!rows.length && <p>Nenhum membro nesta seleção.</p>}
      <ul className="recommendation-list" aria-label="Membros para acompanhar">
        {rows.map((p) => (
          <li className="recommendation-row" key={p.tag}>
            <Person player={p} week={report.week} />
            <Badge value={p.operationalStatus.value} />
            <p className="recommendation-reason">
              {p.operationalStatus.reason}
            </p>
            {recurring.has(p.tag) && (
              <p>
                Duas guerras oficiais abaixo da meta ·{" "}
                {recurring.get(p.tag)?.twoBelow
                  ? "Vínculo elegível nas duas"
                  : "Conferir vínculo e disponibilidade"}
                .
              </p>
            )}
            <MetricView
              name="Evidências do status"
              compact
              metric={p.operationalStatus}
            />
            {admin && (
              <Link
                to={
                  "/expulsoes?" +
                  new URLSearchParams({ week: report.week, membro: p.tag })
                }
              >
                Ver na revisão semanal →
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RegisteredEvaluations() {
  const admin = useAdmin();
  const client = useQueryClient();
  const [week, setWeek] = useState("");
  const requestKey = useRef({ week: "", key: crypto.randomUUID() });
  const save = useMutation({
    mutationFn: () =>
      api<Evaluation>("/recommendations/evaluations", {
        week: week || null,
        idempotencyKey: requestKey.current.key,
      }),
    onSuccess: () => {
      requestKey.current.key = crypto.randomUUID();
      return client.invalidateQueries();
    },
  });
  return (
    <>
      <h2>Registrar avaliação</h2>
      {!admin && (
        <p className="muted">
          Registro reservado ao líder; sua conta permite consulta das
          avaliações.
        </p>
      )}
      <p className="muted">
        Guarda uma cópia dos resultados e regras para consultar mudanças de
        status. Selecione a segunda-feira da semana; vazio usa a semana atual.
      </p>
      <div className="toolbar">
        <input
          type="date"
          aria-label="Semana da avaliação"
          value={week}
          onChange={(e) => {
            setWeek(e.target.value);
            requestKey.current = {
              week: e.target.value,
              key: crypto.randomUUID(),
            };
          }}
        />
        <button
          className="primary"
          disabled={save.isPending || !admin}
          onClick={() => save.mutate()}
        >
          {save.isPending ? "Registrando…" : "Registrar avaliação"}
        </button>
      </div>
      {save.error && (
        <p role="alert" className="error">
          {save.error.message}
        </p>
      )}
      {save.data && (
        <p role="status">
          Avaliação registrada.{" "}
          <Link to={"/recomendacoes/" + save.data.id}>
            Consultar evidências →
          </Link>
        </p>
      )}
      <h2>Avaliações anteriores</h2>
      <Paged<Evaluation>
        path="/recommendations/evaluations"
        render={(items) => (
          <div className="timeline">
            {items.map((e) => (
              <article key={e.id}>
                <small>
                  Registrada em {date(e.createdAt)} · {e.formulaVersion}
                </small>
                <h3>
                  <Link to={"/recomendacoes/" + e.id}>
                    Semana de {date(e.week)}
                  </Link>
                </h3>
              </article>
            ))}
          </div>
        )}
      />
    </>
  );
}
function EvaluationDetail({ id }: { id: string }) {
  const admin = useAdmin();
  const q = useApi<Evaluation>("/recommendations/evaluations/" + id);
  const client = useQueryClient();
  const final = useMutation({
    mutationFn: () =>
      api("/recommendations/evaluations/" + id + "/finalize-awards", {}),
    onSuccess: () => client.invalidateQueries(),
  });
  return (
    <>
      <Link to="/recomendacoes?tipo=avaliacoes">← Avaliações</Link>
      <Heading title="Detalhes da avaliação" />
      <QueryState query={q}>
        {q.data && (
          <>
            <p className="lede">
              Semana de {date(q.data.week)} · registrada em{" "}
              {date(q.data.createdAt)} · corte em {date(q.data.analysisCutoff)}{" "}
              · fórmula {q.data.formulaVersion}
            </p>
            <Metrics metrics={q.data.report.clan} />
            <h2>Destaques desta avaliação</h2>
            <div className="awards">
              {q.data.report.highlights.map((h) => (
                <article className="panel" key={h.title}>
                  <h3>{title(h.title)}</h3>
                  <p>{h.playerTag || "Sem elegível"}</p>
                  <MetricView name="Critérios" metric={h.result} />
                </article>
              ))}
            </div>
            <div className="callout">
              <b>Formalizar títulos locais</b>
              <p>
                Preserva os vencedores acima de forma definitiva para esta
                semana. Só é permitido para uma semana encerrada e elegível; não
                altera membros na Supercell.
              </p>
              <button
                disabled={final.isPending || final.isSuccess || !admin}
                onClick={() => final.mutate()}
              >
                {final.isSuccess
                  ? "Títulos formalizados"
                  : final.isPending
                    ? "Formalizando…"
                    : "Formalizar estes títulos"}
              </button>
              {final.error && (
                <p className="error" role="alert">
                  {final.error.message}
                </p>
              )}
            </div>
            <h2>Membros na avaliação</h2>
            {q.data.report.players.map((p) => (
              <details className="panel" key={p.tag}>
                <summary>
                  {p.name} · {String(p.operationalStatus.value || "Sem status")}
                </summary>
                <p>{p.operationalStatus.reason}</p>
                <MetricView name="Status" metric={p.operationalStatus} />
                <MetricView name="Candidatura" metric={p.elderCandidate} />
                <MetricView
                  name="Contexto histórico"
                  metric={p.historicalContext}
                />
                <MetricView name="Participação" metric={p.participation} />
                <Metrics metrics={p.metrics} />
                <WarHistory player={p} />
                <Donations player={p} />
              </details>
            ))}
            <details className="panel">
              <summary>Regras preservadas</summary>
              <pre>
                {JSON.stringify(q.data.report.recommendationRules, null, 2)}
              </pre>
            </details>
          </>
        )}
      </QueryState>
    </>
  );
}
export function Awards() {
  const [historyTitle, setHistoryTitle] = useState("");
  const [historyTag, setHistoryTag] = useState("");
  const recipients = useApi<{tag: string; name: string}[]>("/recommendations/awards/recipients", 60000);
  const params = new URLSearchParams();
  if (historyTitle) params.set("title", historyTitle);
  if (historyTag) params.set("tag", historyTag);
  const winnerName = (tag: string) => q.data?.players.find(p => p.tag === tag)?.name
    || recipients.data?.find(p => p.tag === tag)?.name || tag;
  const q = useApi<Report>("/analytics", 60000);
  const automation = useApi<{
    enabled: boolean;
    schedule: string;
    timezone: string;
    closingWeek: string;
    pending: boolean;
  }>("/recommendations/automation", 60000);
  return (
    <>
      <Heading eyebrow="RECONHECIMENTO" title="Premiações" />
      <h2>Premiações do clã</h2>
      <LegendaryAward highlights={<QueryState query={q}>
          {q.data?.highlights.filter(h => h.title !== "ALMA_IMORTAL").map((h) => (
            <AwardCard
              key={h.title}
              highlight={h}
              players={q.data.players}
              week={q.data.week}
            />
          ))}
          <ImmortalCard />
        </QueryState>} />
      <div className="callout">
        <Link to="/recomendacoes?tipo=candidatos">
          Avaliar candidatos a Ancião →
        </Link>
        <p>
          Consulte critérios, pendências e acompanhamentos na área de
          desenvolvimento dos membros.
        </p>
      </div>
      {automation.data && (
        <div className="callout">
          <b>
            {automation.data.enabled
              ? `Fechamento automático: ${automation.data.schedule} · ${automation.data.timezone}`
              : "Fechamento automático desativado"}
          </b>
          <p>
            {automation.data.pending
              ? "Aguardando resultado oficial ou dados suficientes para publicar o fechamento de "
              : "Premiações publicadas para o fechamento de "}
            {date(automation.data.closingWeek)}.
          </p>
          <p>
            Com o sistema ligado, novas tentativas ocorrem a cada 15 minutos.
            Categorias sem amostra suficiente ficam sem vencedor; as limitações
            permanecem nas evidências. Doações usam a semana anterior à
            publicação da guerra.
          </p>
        </div>
      )}
      <h2>Histórico de premiações</h2>
      <div className="toolbar" role="group" aria-label="Filtrar histórico de premiações">
        <label>Título
          <select value={historyTitle} onChange={e => setHistoryTitle(e.target.value)}>
            <option value="">Todos os títulos</option>
            {["CAPITAO_DA_GUERRA", "GUARDIAO_DA_FROTA", "ALMA_IMORTAL", "FANTASMA_LENDARIO"].map(key =>
              <option key={key} value={key}>{title(key)}</option>)}
          </select>
        </label>
        <label>Membro
          <select value={historyTag} onChange={e => setHistoryTag(e.target.value)}>
            <option value="">Todos os membros</option>
            {recipients.data?.map(p => <option key={p.tag} value={p.tag}>{p.name} · {p.tag}</option>)}
          </select>
        </label>
        {recipients.isError && <button onClick={() => recipients.refetch()}>Recarregar membros</button>}
        {(historyTitle || historyTag) && <button onClick={() => { setHistoryTitle(""); setHistoryTag(""); }}>Limpar filtros</button>}
      </div>
      <Paged<Award | LegendaryHistoryEntry | ImmortalHistoryEntry>
        path={"/recommendations/awards/history" + (params.size ? "?" + params.toString() : "")}
        empty="Nenhuma premiação encontrada nesta seleção."
        refetchInterval={60000}
        render={(items) => (
          <div className="timeline">
            {items.map((a) => a.evaluationId === null
              ? a.title === "ALMA_IMORTAL" ? <ImmortalHistoryCard key={"season"+a.evidence.season} entry={a} />
                : <LegendaryHistoryCard key={a.week + a.title} entry={a} />
              : <article key={a.week + a.title}>
                <small>
                  Semana de {date(a.week)} · formalizado em{" "}
                  {date(a.finalizedAt)}
                </small>
                <h3>{title(a.title)}</h3>
                <Link to={"/membros/" + encodeURIComponent(a.playerTag)}>
                  {winnerName(a.playerTag)}
                </Link>
                <TraditionalAwardSummary highlight={a.evidence} week={a.week}
                  name={winnerName(a.playerTag)}
                  final decks={a.evidence.result.reason.match(/decks=(\d+)/)?.[1]} />
                <MetricView
                  compact
                  name="Evidências"
                  metric={a.evidence.result}
                />
                {a.title === "CAPITAO_DA_GUERRA" || a.title === "GUARDIAO_DA_FROTA"
                  ? <Link to={weeklyAwardPath(a.title, a.week)}>Consultar disputa →</Link>
                  : <Link to={"/recomendacoes/" + a.evaluationId}>Avaliação original →</Link>}
              </article>
            )}
          </div>
        )}
      />
    </>
  );
}
