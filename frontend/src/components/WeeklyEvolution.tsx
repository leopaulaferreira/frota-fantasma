import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { date, dateTime, format, type Report } from "../lib/api";
import { evolutionSeries } from "../lib/evolution";

const charts = [
  ["averagePoints", "Média de pontos", ""],
  ["participationPercent", "Participação", "%"],
  ["observedDonations", "Doações observadas", ""],
] as const;

export function WeeklyEvolution({ report }: { report: Report }) {
  const navigate = useNavigate();
  function destination(key: string, week: string) {
    if (key === "observedDonations") return `/membros/doacoes?week=${week}&ex=1&mode=observed`;
    return `/comparativo?week=${week}`;
  }
  const [mobileMetric, setMobileMetric] = useState<string>("averagePoints");
  const [index, select] = useState(7);
  const series = charts.map(([key, title, unit]) => ({ key, title, unit, rows: evolutionSeries(report, key) }));
  const week = series[0].rows[index].week;
  const current = week === report.week;
  const captures = report.players.flatMap(p => p.donations.filter(d => d.week === week && d.counterCapturedAt).map(d => d.counterCapturedAt!));
  const latest = captures.sort().at(-1);
  return (
    <section className="weekly-evolution" aria-labelledby="evolution-title">
      <div className="section-head">
        <h2 id="evolution-title">Evolução semanal</h2>
        <span className="muted">Últimas 8 semanas</span>
      </div>
      <p className="muted">Guerras por semana de publicação. As doações incluem ex-membros e representam o mínimo observado.</p>
      <label className="evolution-switch">Indicador
        <select aria-label="Indicador" value={mobileMetric} onChange={e => setMobileMetric(e.target.value)}>
          {charts.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </label>
      <div className="evolution-grid">
        {series.map(({key, title, unit, rows}) => {
          const maximum = key === "participationPercent" ? 100 : Math.max(1, ...rows.map(s => s.value ?? 0));
          return <article className="evolution-card" data-mobile-active={key === mobileMetric} key={key}>
            <h3>{title}</h3>
            <ol className="evolution-bars" aria-label={title}>
              {rows.map(({ week, value, partial }, i) => (
                <li key={week} data-selected={i === index}>
                  <button type="button" aria-pressed={i === index}
                    aria-label={`${title}, semana de ${date(week)}, ${value === null ? "sem dados" : format(value) + unit}`}
                    onPointerEnter={e => { if (e.pointerType === "mouse") select(i); }} onPointerDown={() => select(i)} onFocus={() => select(i)} onClick={() => {
                      select(i);
                      if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) navigate(destination(key, week));
                    }}
                    onKeyDown={e => {
                      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                      e.preventDefault();
                      const target = e.key === "ArrowLeft" ? e.currentTarget.parentElement?.previousElementSibling : e.currentTarget.parentElement?.nextElementSibling;
                      target?.querySelector("button")?.focus();
                    }}>
                    <span className="evolution-value">{value === null ? "—" : format(value) + unit}</span>
                    <span className="evolution-track" aria-hidden="true">
                      {value !== null ? <span className={partial && week !== report.week ? "partial" : ""} style={{height: `${Math.min(100, value / maximum * 100)}%`}} /> : <span className="evolution-gap">—</span>}
                    </span>
                    <span className="evolution-date">{date(week).slice(0, 5)}{key === "observedDonations" && week === report.week && <small className="evolution-open">Em andamento</small>}</span>
                  </button>
                </li>
              ))}
            </ol>
          </article>;
        })}
      </div>
      <p className="evolution-legend">Dourado · semana selecionada　 Hachurado · cobertura parcial　 — sem dados</p>
      <section className="evolution-detail" aria-label="Detalhe da semana selecionada">
        <strong>Semana de {date(week)}{current && " · Em andamento"}</strong>
        <ul>{series.map(({key,title,unit,rows}) => {
          const row = rows[index], previous = rows[index - 1]?.value;
          const delta = row.value !== null && previous != null ? row.value - previous : null;
          return <li key={key}><Link to={destination(key, week)}>{title}</Link>: <b>{row.value == null ? "Sem dados" : format(row.value) + unit}</b>
            {delta !== null && !(current && key === "observedDonations") && ` (${delta > 0 ? "+" : ""}${format(delta)}${unit === "%" ? " p.p." : ""} vs. semana anterior)`}
            {row.partial && !current && " · Cobertura parcial"}
          </li>;
        })}</ul>
        {latest && <small>Última coleta de doações da semana: {dateTime(latest)}</small>}
      </section>
    </section>
  );
}
