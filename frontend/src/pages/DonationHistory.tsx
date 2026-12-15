import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApi, date, dateTime, format, num, type Report } from "../lib/api";
import { donationWeeks, observedWindow, regularityWeeks, donationRegularity } from "../lib/donationHistory";
import {
  Heading,
  QueryState,
  Table,
  Person,
  MetricView,
  Empty,
} from "../components/ui";
import { useAdmin } from "../lib/auth";
import type { WeeklyReviewReport } from "../lib/weeklyReview";
import { shiftWeek } from "../lib/weeks";
import { MemberNavigation } from "../components/MemberNavigation";

export function DonationHistory() {
  const admin = useAdmin();
  const [zeroOnly, setZeroOnly] = useState(false);
  const showReview = admin && zeroOnly;
  const query = useApi<Report>("/analytics", 60000);
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("membro") || "");
  const [former, setFormer] = useState(params.get("ex") === "1");
  const [mode, setMode] = useState(params.get("mode") === "observed" ? "observed" : "counter");
  const report = query.data;
  const weeks = report ? donationWeeks(report.week) : [];
  const requestedWeek = params.get("week");
  const historicalWeek = requestedWeek && report?.evolution.some(w => w.week === requestedWeek) && !weeks.includes(requestedWeek) ? requestedWeek : null;
  const selectedWeek =
    requestedWeek === "all" || historicalWeek || weeks.includes(requestedWeek || "")
      ? requestedWeek!
      : report?.week || "";
  const visibleWeeks =
    selectedWeek === "all" ? weeks : selectedWeek ? [selectedWeek] : [];
  const referenceWeek = selectedWeek === "all" ? report?.week : selectedWeek;
  const completedWeeks = referenceWeek ? regularityWeeks(referenceWeek) : [];
  const selectWeek = (week: string) => {
    const next = new URLSearchParams(params);
    next.set("week", week);
    setParams(next);
  };
  const rows = (report?.players || [])
    .filter(
      (p) =>
        (former || p.currentMember) &&
        (p.name + p.tag)
          .toLocaleLowerCase("pt-BR")
          .includes(search.trim().toLocaleLowerCase("pt-BR")),
    )
    .map((p) => ({ p, ...observedWindow(p, visibleWeeks) }))
    .sort((a, b) => {
      const value = (row: typeof a) =>
        mode === "observed"
          ? row.total
          : num(
              row.p.donations.find(
                (d) =>
                  d.week ===
                  (selectedWeek === "all" ? report?.week : selectedWeek),
              )?.lastCounter,
            );
      return (
        (value(b) ?? -1) - (value(a) ?? -1) || a.p.tag.localeCompare(b.p.tag)
      );
    });
  return (
    <>
      <Heading eyebrow="MEMBROS" title="Doações" />
      <MemberNavigation week={selectedWeek} />
      <QueryState query={query}>
        {report && (
          <>
            <div className="section-head">
              <h2>Regularidade e histórico</h2>
            </div>
            <p className="muted">A regularidade considera as quatro semanas anteriores à semana de {date(referenceWeek)}.
              Cada valor mostra o ganho observado entre coletas. Um zero indica que as leituras disponíveis não registraram aumento.</p>
            <div className="toolbar">
              <label>
                Semana
                <select
                  aria-label="Filtrar semana de doações"
                  value={selectedWeek}
                  onChange={(e) => selectWeek(e.target.value)}
                >
                  {historicalWeek && <option value={historicalWeek}>Semana de {date(historicalWeek)}</option>}
                  {[...weeks].reverse().map((week) => (
                    <option key={week} value={week}>
                      {week === report.week
                        ? "Semana atual"
                        : "Semana de " + date(week)}
                      {week === report.week ? " · " + date(week) : ""}
                    </option>
                  ))}
                  <option value="all">Todas as últimas 6 semanas</option>
                </select>
              </label>
              <input
                aria-label="Buscar no histórico de doações"
                placeholder="Nome ou tag…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {admin && <label className="check">
                <input type="checkbox" checked={zeroOnly} onChange={event => setZeroOnly(event.target.checked)} />
                Duas semanas completas com zero doações
              </label>}
              {!showReview && <>
              <select
                aria-label="Valores do histórico de doações"
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="counter">
                  Último contador salvo por semana
                </option>
                <option value="observed">Doações observadas no período</option>
              </select>
              <label className="check">
                <input
                  type="checkbox"
                  checked={former}
                  onChange={(e) => setFormer(e.target.checked)}
                />
                Incluir ex-membros
              </label>
              </>}
            </div>
            {showReview && referenceWeek ? <ZeroDonationReview week={referenceWeek} search={search} /> : <>
            <p className="muted">
              {mode === "counter"
                ? "Cada coluna mostra o último número informado pelo jogo naquela semana, com horário da captura. O número pode ser anterior ao fechamento ou posterior a um reset; abra a explicação para conferir. Ordem: contador da semana selecionada (semana atual na visão de seis semanas)."
                : "Diferenças entre coletas, considerando resets detectados. São limites inferiores: doações anteriores à primeira coleta e lacunas podem ficar de fora. Ordem: doações observadas no período selecionado."}{" "}
              Sem coleta significa desconhecido, não zero.
            </p>
            <p role="status">
              {rows.length} membros nesta seleção ·{" "}
              {visibleWeeks.length === 1
                ? "semana de " + date(visibleWeeks[0])
                : "6 semanas na consulta"}
            </p>
            <div
              className={
                selectedWeek === "all" ? "donation-window" : "donation-week"
              }
            >
              <Table
                headers={[
                  "Membro",
                  "Regularidade · 4 semanas",
                  ...visibleWeeks.map(
                    (w) => date(w) + (w === report.week ? " · atual" : ""),
                  ),
                  selectedWeek === "all"
                    ? "Acumulado observado"
                    : "Doações observadas no período",
                ]}
              >
                {rows.map(({ p, total, knownWeeks }) => {
                  const regularity = donationRegularity(p, completedWeeks);
                  return (
                  <tr key={p.tag}>
                    <td>
                      <Person player={p} />
                      {!p.currentMember && <small>Ex-membro</small>}
                    </td>
                    <td className="donation-regularity">
                      <strong>{regularity.observed ? `Com doação em ${regularity.positive} de ${regularity.observed} ${regularity.observed === 1 ? "semana observada" : "semanas observadas"}` : "Sem dados"}</strong>
                      <div className="donation-readings">
                        {completedWeeks.map((week, index) => (
                          <span key={week} data-positive={(regularity.values[index] ?? 0) > 0}>
                            <small>{date(week).slice(0, 5)}</small>
                            {regularity.values[index] === null ? "Sem dados" : format(regularity.values[index])}
                          </span>
                        ))}
                      </div>
                    </td>
                    {visibleWeeks.map((week) => {
                      const period = p.donations.find((d) => d.week === week);
                      const metric =
                        mode === "counter"
                          ? period?.lastCounter
                          : period?.observedDonations;
                      return (
                        <td key={week}>
                          {metric ? (
                            <MetricView
                              compact
                              name={
                                (mode === "counter"
                                  ? "Contador salvo"
                                  : "Doações observadas") +
                                " · " +
                                date(week)
                              }
                              metric={metric}
                            />
                          ) : (
                            <span className="muted">Sem coleta</span>
                          )}
                          {mode === "counter" && period?.counterCapturedAt && (
                            <small>
                              Captura: {dateTime(period.counterCapturedAt)}
                            </small>
                          )}
                        </td>
                      );
                    })}
                    <td>
                      <strong>
                        {total === null ? "Sem dados" : format(total)}
                      </strong>
                      <small>
                        {knownWeeks}/{visibleWeeks.length}{" "}
                        {visibleWeeks.length === 1
                          ? "semana com diferenças calculáveis"
                          : "semanas com diferenças calculáveis"}
                      </small>
                      <small>
                        Parcial · considera doações observadas, não a soma dos
                        contadores
                      </small>
                    </td>
                  </tr>
                  );
                })}
              </Table>
            </div>
            {!rows.length && (
              <Empty>Nenhum membro corresponde aos filtros.</Empty>
            )}
            </>}
          </>
        )}
      </QueryState>
    </>
  );
}

function ZeroDonationReview({ week, search }: { week: string; search: string }) {
  const review = useApi<WeeklyReviewReport>("/leadership/weekly-review?week=" + week, 60000);
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const confirmed = review.data?.members.filter(member => member.participation?.twoZeroDonations) ?? [];
  const matches = confirmed.filter(member => (member.name + member.tag).toLocaleLowerCase("pt-BR").includes(term));
  return <QueryState query={review}>
    <p className="muted">Revisão de {date(week)} · elenco do recorte. Exige contadores zerados nas semanas de {date(shiftWeek(week, -2))} e {date(shiftWeek(week, -1))}, com vínculo contínuo e cobertura de até uma hora entre coletas.</p>
    {matches.length ? <Table headers={["Membro", "Semanas zeradas", "Revisão semanal"]}>
      {matches.map(member => (
        <tr key={member.tag}>
          <td>{member.name}<small>{member.tag}</small></td>
          <td>2 de 2 confirmadas</td>
          <td><Link to={"/expulsoes?" + new URLSearchParams({ week, membro: member.tag, criterio: "zeroDonations" })}>Abrir revisão</Link></td>
        </tr>
      ))}
    </Table> : <Empty>{confirmed.length ? "Nenhum membro corresponde à busca." : "Nenhum membro com duas semanas zeradas confirmadas neste recorte."}</Empty>}
  </QueryState>;
}
