import { ImmortalCard } from "../components/ImmortalSeason";
import { LegendaryHighlight } from "../components/LegendaryAward";
import "../overview.css";
import { CollectionFreshness } from "../components/CollectionFreshness";
import { WeeklyEvolution } from "../components/WeeklyEvolution";
import { LeadershipSummary } from "../components/LeadershipSummary";
import { useAdmin } from "../lib/auth";
import { LeaderPriorities } from "../components/LeaderPriorities";
import { FleetBanner, AwardCard } from "../components/royale";
import { Link } from "react-router-dom";
import { useApi, date, format, type Report } from "../lib/api";
import { label } from "../lib/labels";
import { QueryState, Metrics, Empty } from "../components/ui";
export function Overview() {
  const admin = useAdmin();
  const q = useApi<Report>("/analytics");
  const r = q.data;
  return (
    <div className="overview">
      <FleetBanner week={r?.week} />
      <QueryState query={q}>
        {r && (
          <>
            <div className="section-head">
              <h2>Resumo da semana</h2>

            </div>
            <CollectionFreshness generatedAt={r.generatedAt} />
            <OverviewLinks report={r} items={[
              ["currentMembers", "clan-emblem", "Ver elenco", "/membros?week=" + r.week],
              ["averageRecentPoints", "crown-emblem", "Ver médias por membro", "/membros?ordem=recentAverage&week=" + r.week],
              ["participationPercent", "war-emblem", "Ver participação por membro", "/membros?ordem=recentParticipation&week=" + r.week],
              ["observedWeeklyDonations", "cards-token", "Ver doações por membro", "/membros/doacoes?mode=observed&ex=1&week=" + r.week],
            ]} />
            <section className="overview-attention" aria-labelledby="attention-title">
              <div className="section-head">
                <h2 id="attention-title">Pendências da semana</h2>
                <Link to="/membros">Ver membros →</Link>
              </div>
              <LeadershipSummary report={r} />
              <OverviewLinks report={r} items={[
                ["membersToObserve", "clan-emblem", "Ver quem observar", "/recomendacoes?tipo=acompanhamento&situacao=OBSERVAR&week=" + r.week],
                ["membersToReview", "clan-emblem", "Ver quem revisar", "/recomendacoes?tipo=acompanhamento&situacao=REVISAR&week=" + r.week],
                ["membersOffline", "clan-emblem", "Ver membros inativos", "/membros?inativos=1&ordem=offlineDays&week=" + r.week],
              ]} />
            </section>
            {admin && <details className="panel overview-priorities">
              <summary>Investigar prioridades e acompanhamentos</summary>
              <LeaderPriorities report={r} />
            </details>}
            <WeeklyEvolution report={r} />
            <div className="section-head">
              <h2>Premiações do clã</h2>
              <Link to="/premiacoes">Histórico de títulos →</Link>
            </div>
            <div className="awards awards-four">
              {r.highlights.filter(h => h.title !== "ALMA_IMORTAL").map((h) => (
                <AwardCard
                  key={h.title}
                  highlight={h}
                  players={r.players}
                  week={r.week}
                />
              ))}
              <ImmortalCard />
              <LegendaryHighlight />
            </div>
            <details className="panel">
            <summary>Consultar indicadores e evidências por semana</summary>
            {r.evolution.length ? (
              r.evolution.map((e) => (
                <details className="panel" key={e.week}>
                  <summary>Semana de {date(e.week)}</summary>
                  <Metrics metrics={e.metrics} />
                </details>
              ))
            ) : (
              <Empty />
            )}
            </details>
            <details className="panel">
              <summary>Todos os indicadores do clã</summary>
              <Metrics metrics={r.clan} />
            </details>
          </>
        )}
      </QueryState>
    </div>
  );
}

function OverviewLinks({ report, items }: { report: Report; items: [string, string, string, string][] }) {
  return <div className="metrics">
    {items.map(([key, icon, action, to]) => {
      const metric = report.clan[key];
      if (!metric) return null;
      return <div className="metric" key={key}>
        <Link className="metric-trigger overview-metric-link" to={to}>
          <img className="metric-icon" src={`/assets/royale/${icon}.png`} alt="" />
          <span className="metric-label">{label(key)}</span>
          <strong className="metric-number">{format(metric.value)}{key === "participationPercent" && typeof metric.value === "number" ? "%" : ""}</strong>
          <span className="quality">{metric.insufficientSample ? "Amostra insuficiente · " : metric.incompletePeriod ? "Parcial · " : ""}{action} →</span>
        </Link>
      </div>;
    })}
  </div>;
}
