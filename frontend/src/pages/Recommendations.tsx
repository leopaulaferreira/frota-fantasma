import { TraditionalAwardSummary } from "../components/TraditionalAwardSummary";
import { LegendaryAward } from "../components/LegendaryAward";
import { ElderProspects } from "../components/ElderProspects";
import { useAdmin } from "../lib/auth";
import { AwardCard } from "../components/royale";
import { useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
  const q = useApi<Report>("/analytics", 60000);
  const [params, setParams] = useSearchParams();
  const requested = params.get("tipo");
  const analysis =
    requested === "acompanhamento" || requested === "avaliacoes"
      ? requested
      : "candidatos";
  return (
    <>
      <Heading eyebrow="AVALIAÇÃO DOS MEMBROS" title="Recomendações" />
      <p className="lede">Consulte candidatos a Ancião, membros em acompanhamento e avaliações registradas.</p>
      <div className="toolbar analysis-switcher">
        <label htmlFor="analysis-type">Tipo de análise</label>
        <select
          id="analysis-type"
          value={analysis}
          onChange={(event) => {
            const next = new URLSearchParams(params);
            next.set("tipo", event.target.value);
            setParams(next);
          }}
        >
          <option value="candidatos">Candidatos a Ancião</option>
          <option value="acompanhamento">Membros para acompanhar</option>
          <option value="avaliacoes">Avaliações registradas</option>
        </select>
      </div>
      {analysis !== "avaliacoes" && (
        <QueryState query={q}>
          {q.data && (
            <>
              {analysis === "candidatos" ? (
                <ElderProspects report={q.data} />
              ) : (
                <>
                  <h2>Membros para acompanhar</h2>
                  <p className="muted">
                    Membros que precisam de atenção por atividade, participação
                    nas guerras ou dados insuficientes. Confira os motivos e
                    converse com o jogador antes de decidir qualquer ação.
                  </p>
                  {!q.data.players.some(
                    (p) =>
                      p.currentMember &&
                      ["OBSERVAR", "REVISAR"].includes(
                        String(p.operationalStatus.value),
                      ),
                  ) && (
                    <p className="muted">
                      Nenhum membro sinalizado para acompanhamento nesta
                      análise.
                    </p>
                  )}
                  <ul
                    className="recommendation-list"
                    aria-label="Membros para acompanhar"
                  >
                    {q.data.players
                      .filter(
                        (p) =>
                          p.currentMember &&
                          ["OBSERVAR", "REVISAR"].includes(
                            String(p.operationalStatus.value),
                          ),
                      )
                      .map((p) => (
                        <li className="recommendation-row" key={p.tag}>
                          <Person player={p} />
                          <Badge value={p.operationalStatus.value} />
                          <p className="recommendation-reason">
                            {p.operationalStatus.reason}
                          </p>
                          <MetricView
                            name="Evidências do status"
                            compact
                            metric={p.operationalStatus}
                          />
                        </li>
                      ))}
                  </ul>
                </>
              )}
            </>
          )}
        </QueryState>
      )}
      {analysis === "avaliacoes" && <RegisteredEvaluations />}
    </>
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
      <h2>Premiações da semana</h2>
      <LegendaryAward highlights={<QueryState query={q}>
          {q.data?.highlights.map((h) => (
            <AwardCard
              key={h.title}
              highlight={h}
              players={q.data.players}
              week={q.data.week}
            />
          ))}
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
      <h2>Títulos tradicionais formalizados</h2>
      <Paged<Award>
        path="/recommendations/awards"
        refetchInterval={60000}
        render={(items) => (
          <div className="timeline">
            {items.map((a) => (
              <article key={a.week + a.title}>
                <small>
                  Semana de {date(a.week)} · formalizado em{" "}
                  {date(a.finalizedAt)}
                </small>
                <h3>{title(a.title)}</h3>
                <Link to={"/membros/" + encodeURIComponent(a.playerTag)}>
                  {q.data?.players.find((p) => p.tag === a.playerTag)?.name ||
                    a.playerTag}
                </Link>
                <TraditionalAwardSummary allowCopy highlight={a.evidence} week={a.week}
                  name={q.data?.players.find((p) => p.tag === a.playerTag)?.name || a.playerTag}
                  final decks={a.evidence.result.reason.match(/decks=(\d+)/)?.[1]} />
                <MetricView
                  compact
                  name="Evidências"
                  metric={a.evidence.result}
                />
                <Link to={"/recomendacoes/" + a.evaluationId}>
                  Avaliação original →
                </Link>
              </article>
            ))}
          </div>
        )}
      />
    </>
  );
}
