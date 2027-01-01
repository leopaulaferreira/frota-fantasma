import { ImmortalHistoryCard, type ImmortalHistoryEntry } from "../components/ImmortalSeason";
import { MemberWarChart } from "../components/MemberWarChart";
import { MemberNavigation } from "../components/MemberNavigation";
import { PlayerReview } from "../components/PlayerReview";
import { offlineDuration } from "../lib/weeklyReview";
import { mondayOf, shiftWeek } from "../lib/weeks";
import { useAdmin } from "../lib/auth";
import { LeaderNotes } from "../components/LeaderNotes";
import { useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  useApi,
  date,
  dateTime,
  format,
  tagPath,
  num,
  type Player,
  type Report,
  type Award,
} from "../lib/api";
import { label, title } from "../lib/labels";
import {
  Heading,
  QueryState,
  Metrics,
  MetricView,
  Badge,
  Person,
  Table,
  Empty,
  Paged,
} from "../components/ui";
function observedOfflineSeconds(player: Player) {
  const days = num(player.metrics.offlineDays);
  if (days === null) return null;
  const capture = player.metrics.offlineDays.period.to;
  const activity = player.metrics.lastKnownActivity?.value;
  const elapsed = capture && typeof activity === "string" ? (Date.parse(capture) - Date.parse(activity)) / 1000 : NaN;
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : days * 86400;
}

export function Members() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const sort = params.get("ordem") || "recentAverage";
  const offline = sort === "offlineDays";
  const [minDays, setMinDays] = useState("");
  const week = offline ? "" : mondayOf(params.get("week") || "");
  const current = useApi<Report>("/analytics");
  const q = useApi<Report>("/analytics" + (week ? "?week=" + week : ""), offline ? 60000 : false);
  const [compare, setCompare] = useState(false);
  const selectedWeek = week || current.data?.week;
  const selectWeek = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set("week", value);
    else next.delete("week");
    setParams(next);
  };
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [role, setRole] = useState("");
  const inactiveOnly = params.get("inativos") === "1";
  const offlineLimit = Number(q.data?.recommendationRules.settings.analytics.offlineDays);
  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (key === "ordem" && value === "offlineDays") next.delete("week");
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }
  const [former, setFormer] = useState(false);
  const sortValue = (player: Player) => {
    if (offline) return observedOfflineSeconds(player) ?? -Infinity;
    const metric = player.metrics[sort];
    if (sort === "recentParticipation" && typeof metric?.value === "string") {
      const [participated, wars] = metric.value.split("/").map(Number);
      return wars > 0 && Number.isFinite(participated) ? participated / wars : -Infinity;
    }
    return num(metric) ?? -Infinity;
  };
  const players = (q.data?.players || [])
    .filter(
      (p) =>
        ((former && !offline) || p.currentMember) &&
        (!offline || minDays === "" || (num(p.metrics.offlineDays) ?? -1) >= Number(minDays)) &&
        (p.name + p.tag).toLowerCase().includes(search.toLowerCase()) &&
        (!inactiveOnly || (num(p.metrics.offlineDays) !== null && !p.metrics.offlineDays.incompletePeriod &&
          Number(p.metrics.offlineDays.value) >= offlineLimit)) &&
        (!status || p.operationalStatus.value === status) &&
        (!role || p.role === role),
    )
    .sort((a, b) => sortValue(b) - sortValue(a));
  return (
    <>
      <Heading eyebrow="MEMBROS" title="Membros do clã" />
      <MemberNavigation week={week} />
      <p className="lede">
        {offline ? "Tempo entre a última atividade do membro e a captura do elenco, do maior para o menor."
          : "Consulte pontos, participação e doações. Filtre por cargo ou situação e abra o perfil para ver o histórico do membro."}
      </p>
      {!offline && q.data && <section className="page-pulse" aria-label="Resumo dos membros">
        <div className="section-head">
          <h2>Resumo dos membros</h2>
        </div>
        <p className="muted">Indicadores do clã na semana consultada, antes dos filtros da lista.</p>
        <Metrics metrics={q.data.clan} keys={["currentMembers", "averageRecentPoints", "participationPercent", "observedWeeklyDonations"]} />
      </section>}
      {!offline && <div className="toolbar" aria-label="Período dos membros">
        <label>
          Consultar semana de
          <input
            type="date"
            aria-label="Data da semana"
            value={selectedWeek || ""}
            max={current.data?.week}
            onChange={(e) => selectWeek(mondayOf(e.target.value))}
          />
        </label>
        <button onClick={() => selectWeek("")}>Semana atual</button>
        <button
          disabled={!current.data}
          onClick={() =>
            current.data && selectWeek(shiftWeek(current.data.week, -1))
          }
        >
          Semana passada
        </button>
        <label className="check">
          <input
            type="checkbox"
            checked={compare}
            onChange={(e) => setCompare(e.target.checked)}
          />
          Comparar doações entre semanas
        </label>
      </div>}
      {!offline && selectedWeek && (
        <p className="muted">
          Semana de {date(selectedWeek)} · Calendário{" "}
          {String(
            current.data?.recommendationRules.settings.analytics.timezone ||
              "configurado no sistema",
          )}{" "}
          ·{" "}
          {week
            ? "Consulta histórica: elenco e indicadores até o fim da semana selecionada, ou até a coleta mais recente se ainda estiver em andamento."
            : "Semana atual em acompanhamento."}{" "}
          Doações são limites inferiores observados nas coletas salvas; o reset
          do jogo não apaga esse histórico. As médias de guerra consideram até
          quatro guerras publicadas até o recorte, não apenas a guerra dessa
          semana.
        </p>
      )}
      <div className="section-head">
        <h2>{offline ? "Membros por tempo offline" : "Lista de membros"}</h2>
        {!offline && <button onClick={() => updateFilter("ordem", "offlineDays")}>Dias offline</button>}
      </div>
      {inactiveOnly && <button onClick={() => updateFilter("inativos", "")}>
        {Number.isFinite(offlineLimit) ? `Inativos há ${offlineLimit} dias ou mais` : "Somente inativos"} · Limpar filtro
      </button>}
      <div className="toolbar">
        <input
          aria-label="Buscar membro"
          placeholder="Buscar nome ou tag…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Filtrar status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Todos os status</option>
          {["MANTER", "OBSERVAR", "REVISAR"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Filtrar cargo"
          value={role}
          onChange={(e) => setRole(e.target.value)}
        >
          <option value="">Todos os cargos</option>
          <option value="member">Membro</option>
          <option value="elder">Ancião</option>
          <option value="coLeader">Colíder</option>
          <option value="leader">Líder</option>
        </select>
        <select
          aria-label="Ordenar membros"
          value={sort}
          onChange={(e) => {
            if (e.target.value === "weeklyDonations") {
              const destination = new URLSearchParams();
              if (search) destination.set("membro", search);
              if (former) destination.set("ex", "1");
              if (week) destination.set("week", week);
              navigate(
                "/membros/doacoes" +
                  (destination.size ? "?" + destination.toString() : ""),
              );
            } else updateFilter("ordem", e.target.value);
          }}
        >
          {[
            "recentAverage",
            "recentParticipation",
            "historicalAverage",
            "frotaScore",
            "weeklyDonations",
            "offlineDays",
            "trophies",
            "recentDecks",
            "recentPoints",
          ].map((k) => (
            <option key={k} value={k}>
              {k === "weeklyDonations" ? "Doações" : k === "offlineDays" ? "Dias offline" : label(k)}
            </option>
          ))}
        </select>
        {offline ? <label>Mínimo de dias offline
          <input type="number" min="0" step="1" placeholder="Todos" value={minDays}
            onChange={e => setMinDays(e.target.validity.valid ? e.target.value : "")} />
        </label> : <label>
          <input
            type="checkbox"
            checked={former}
            onChange={(e) => setFormer(e.target.checked)}
          />{" "}
          {week
            ? "Incluir membros que saíram até o recorte"
            : "Incluir ex-membros"}
        </label>}
      </div>
      <QueryState query={q}>
        <p className="muted">{players.length} membros encontrados</p>
        {offline ? (
          <Table headers={["Membro", "Tempo offline", "Última atividade", "Coleta do elenco"]}>
            {players.map(p => {
              const seconds = observedOfflineSeconds(p);
              const activity = p.metrics.lastKnownActivity?.value;
              const capture = p.metrics.offlineDays?.period.from;
              return <tr key={p.tag}>
                <td><Person player={p} /></td>
                <td>{seconds === null ? "Sem leitura" : offlineDuration(seconds)}</td>
                <td>{typeof activity === "string" ? dateTime(activity) : "Sem leitura"}</td>
                <td>{capture ? dateTime(capture) : "Sem coleta"}</td>
              </tr>;
            })}
          </Table>
        ) : compare && selectedWeek && q.data ? (
          <DonationComparison
            key={selectedWeek}
            week={selectedWeek}
            players={players}
            maxWeek={current.data?.week || selectedWeek}
          />
        ) : (
          <Table
            headers={[
              "Membro",
              "Status",
              "Média • 4 guerras",
              "Participação",
              "Frota Score",
              "Doações" + (q.data ? " · " + date(q.data.week) : ""),
            ]}
          >
            {players.map((p) => (
              <tr key={p.tag}>
                <td>
                  <Person player={p} week={week} />
                  {!p.currentMember && (
                    <small>
                      {week ? "Fora do clã no recorte" : "Ex-membro"}
                    </small>
                  )}
                </td>
                <td>
                  <Badge value={p.operationalStatus.value} />
                </td>
                {[
                  "recentAverage",
                  "recentParticipation",
                  "frotaScore",
                  "weeklyDonations",
                ].map((k) => (
                  <td key={k}>
                    <MetricView compact name={label(k)} metric={p.metrics[k]} />
                  </td>
                ))}
              </tr>
            ))}
          </Table>
        )}
        {!players.length && (
          <Empty>Nenhum membro corresponde aos filtros.</Empty>
        )}
      </QueryState>
    </>
  );
}
export function PlayerProfile() {
  const admin = useAdmin();
  const [params] = useSearchParams();
  const { tag = "" } = useParams();
  const week = mondayOf(params.get("week") || "");
  const q = useApi<Player>(
    "/analytics/players/" + tagPath(tag) + (week ? "?week=" + week : ""),
  );
  const [tab, setTab] = useState(
    params.get("tab") === "notas" && admin
      ? "Notas da liderança"
      : "Visão geral",
  );
  const p = q.data;
  return (
    <>
      <Link className="back" to={"/membros" + (week ? "?week=" + week : "")}>
        ← Membros
      </Link>
      {week && (
        <p className="callout">
          Consulta histórica · semana de {date(week)}. Cargo, associação e
          indicadores correspondem ao recorte; notas da liderança continuam
          atuais.{" "}
          <Link to={"/membros/" + tagPath(tag)}>Ver perfil atual →</Link>
        </p>
      )}
      <QueryState query={q}>
        {p && (
          <>
            <Heading
              eyebrow={
                p.tag +
                " · " +
                (week
                  ? p.currentMember
                    ? "NO CLÃ NO RECORTE"
                    : "FORA DO CLÃ NO RECORTE"
                  : p.currentMember
                    ? "MEMBRO ATUAL"
                    : "EX-MEMBRO")
              }
              title={p.name}
            >
              <Badge value={p.operationalStatus.value} />
              <Link
                className="button"
                to={"/comparar?tags=" + encodeURIComponent(p.tag)}
              >
                Comparar membro
              </Link>
            </Heading>
            <div className="toolbar">
              {!week && p.currentMember && p.role === "member" && (
                <Link to={`/recomendacoes?${new URLSearchParams({ tipo: "candidatos", membro: p.tag })}`}>Consultar candidatura a Ancião →</Link>
              )}
              {admin && <Link to={`/expulsoes?${new URLSearchParams({ membro: p.tag, ...(week ? { week } : {}) })}`}>Abrir revisão semanal deste membro →</Link>}
            </div>
            <div className="tabs">
              {[
                "Visão geral",
                "Guerras",
                "Linha do tempo",
                "Doações",
                "Premiações",
                "Todas as métricas",
                ...(admin ? ["Notas da liderança"] : []),
              ].map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  className={tab === t ? "active" : ""}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            {admin && tab === "Notas da liderança" && (
              <>
                <PlayerReview key={`${p.tag}:${week}`} tag={p.tag} week={week} />
                <LeaderNotes key={p.tag} tag={p.tag} />
              </>
            )}
            {tab === "Visão geral" && (
              <>
                <Metrics
                  metrics={p.metrics}
                  keys={[
                    "recentAverage",
                    "historicalAverage",
                    "recentParticipation",
                    "frotaScore",
                    "recentDecks",
                    "completeStandardWars",
                    "weeklyDonations",
                    "offlineDays",
                    "lastKnownActivity",
                    "trophies",
                    "observedTenureDays",
                    "recentTrendPoints",
                  ]}
                />
                <h2>Situação do membro</h2>
                <div className="metrics">
                  {(
                    [
                      "operationalStatus",
                      "historicalContext",
                      "participation",
                      "elderCandidate",
                    ] as const
                  ).map((k) => (
                    <MetricView key={k} name={label(k)} metric={p[k]} />
                  ))}
                </div>
                <div className="callout">
                  <b>Motivos do status</b>
                  <p>{p.operationalStatus.reason}</p>
                  <b>Candidatura a Ancião</b>
                  <p>{p.elderCandidate.reason}</p>
                </div>
                <h2>Composição do Frota Score</h2>
                <Metrics
                  metrics={p.metrics}
                  keys={[
                    "frotaScore",
                    "frotaScoreWar",
                    "frotaScoreDecks",
                    "frotaScoreDonations",
                    "recentAlerts",
                  ]}
                />
                <WarHistory player={p} />
              </>
            )}
            {tab === "Guerras" && <WarHistory player={p} />}
            {tab === "Todas as métricas" && (
              <>
                <p className="lede">
                  Abra qualquer indicador para consultar período, origem, dados
                  usados e motivo.
                </p>
                <Metrics metrics={p.metrics} />
              </>
            )}
            {tab === "Doações" && <Donations player={p} />}
            {tab === "Premiações" && (
              <Paged<Award | ImmortalHistoryEntry>
                path={"/recommendations/players/" + tagPath(tag) + "/awards"}
                empty="Nenhuma premiação formalizada para este membro."
                render={(items) => (
                  <div className="timeline">
                    {items.map((a) => a.evaluationId === null
                      ? <ImmortalHistoryCard key={"season"+a.evidence.season} entry={a} />
                      : <article key={a.week + a.title}>
                        <small>Semana de {date(a.week)}</small>
                        <h3>{title(a.title)}</h3>
                        <MetricView
                          name="Evidências da premiação"
                          metric={a.evidence.result}
                        />
                        <Link to={"/recomendacoes/" + a.evaluationId}>
                          Abrir avaliação original
                        </Link>
                      </article>
                    )}
                  </div>
                )}
              />
            )}
            {tab === "Linha do tempo" && (
              <>
                <h2>Guerras e doações observadas</h2>
                <div className="timeline">
                  {[
                    ...p.wars.map((w) => ({
                      at: w.publishedAt,
                      key: "w" + w.warId,
                      body: (
                        <>
                          <Link to={"/guerras/" + w.warId}>
                            <h3>
                              Guerra · temporada {w.seasonId} / seção{" "}
                              {w.sectionIndex}
                            </h3>
                          </Link>
                          <div className="metrics">
                            <MetricView name="Pontos" metric={w.points} />
                            <MetricView
                              name="Decks usados"
                              metric={w.decksUsed}
                            />
                            <MetricView name="Posição" metric={w.rank} />
                          </div>
                        </>
                      ),
                    })),
                    ...p.donations.map((d) => ({
                      at: d.week,
                      key: "d" + d.week,
                      body: (
                        <>
                          <h3>Doações da semana</h3>
                          <MetricView
                            name="Doações observadas"
                            metric={d.observedDonations}
                          />
                          <small>
                            {d.snapshots} snapshots · {d.detectedResets} resets
                          </small>
                        </>
                      ),
                    })),
                  ]
                    .sort((a, b) => b.at.localeCompare(a.at))
                    .map((e) => (
                      <article key={e.key}>
                        <small>{date(e.at)}</small>
                        {e.body}
                      </article>
                    ))}
                </div>
                <h2>Avaliações e alterações de status</h2>
                <Paged<{
                  evaluationId: string;
                  createdAt: string;
                  week: string;
                  status: string;
                  evidence: Player;
                }>
                  path={"/recommendations/players/" + tagPath(tag) + "/history"}
                  render={(items) => (
                    <div className="timeline">
                      {items.map((s) => (
                        <article key={s.evaluationId}>
                          <small>
                            Avaliação registrada em {date(s.createdAt)} · semana{" "}
                            {date(s.week)}
                          </small>
                          <p>
                            <Badge value={s.status} />
                          </p>
                          <p>{s.evidence.operationalStatus.reason}</p>
                          <MetricView
                            name="Candidatura nesta avaliação"
                            metric={s.evidence.elderCandidate}
                          />
                          <Link to={"/recomendacoes/" + s.evaluationId}>
                            Ver evidências congeladas
                          </Link>
                        </article>
                      ))}
                    </div>
                  )}
                />
                <h2>Entradas, saídas e cargos</h2>
                <Paged<{
                  id: number;
                  type: string;
                  observedAt: string;
                  previousRole: string;
                  currentRole: string;
                }>
                  path={"/players/" + tagPath(tag) + "/events"}
                  render={(items) => (
                    <div className="timeline">
                      {items.map((e) => (
                        <article key={e.id}>
                          <small>{date(e.observedAt)}</small>
                          <h3>{format(e.type)}</h3>
                          <p>
                            {e.previousRole || "—"} → {e.currentRole || "—"}
                          </p>
                        </article>
                      ))}
                    </div>
                  )}
                />
                <h2>Histórico de coletas</h2>
                <Paged<Record<string, unknown>>
                  path={"/players/" + tagPath(tag) + "/history"}
                  render={(items) => (
                    <Table
                      headers={[
                        "Captura",
                        "Troféus",
                        "Contador de doações",
                        "Última atividade registrada",
                        "Cargo",
                      ]}
                    >
                      {items.map((s, i) => (
                        <tr key={i}>
                          <td>{date(String(s.capturedAt))}</td>
                          <td>{format(s.trophies)}</td>
                          <td>{format(s.donations)}</td>
                          <td>{date(s.apiLastSeen as string)}</td>
                          <td>{format(s.role)}</td>
                        </tr>
                      ))}
                    </Table>
                  )}
                />
              </>
            )}
          </>
        )}
      </QueryState>
    </>
  );
}
export function WarHistory({ player: p }: { player: Player }) {
  return (
    <>
      <h2>
        Histórico completo de guerras{" "}
        <span className="muted">/ {p.wars.length}</span>
      </h2>
      <p className="muted">
        Registro ausente significa desconhecido. A meta de 16 decks é uma
        referência, não a capacidade individual confirmada.
      </p>
      {!p.wars.length ? (
        <Empty />
      ) : (
        <>
          <MemberWarChart wars={p.wars} />
          <Table
            headers={[
              "Guerra / publicação",
              "Pontos",
              "Decks",
              "Participação",
              "Posição",
            ]}
          >
            {p.wars.map((w) => (
              <tr key={w.warId}>
                <td>
                  <Link to={"/guerras/" + w.warId}>
                    Temporada {w.seasonId} · seção {w.sectionIndex}
                  </Link>
                  <small>{date(w.publishedAt)}</small>
                </td>
                {(
                  ["points", "decksUsed", "participation", "rank"] as const
                ).map((k) => (
                  <td key={k}>
                    <MetricView compact name={label(k)} metric={w[k]} />
                  </td>
                ))}
              </tr>
            ))}
          </Table>
        </>
      )}
    </>
  );
}
export function Donations({ player: p }: { player: Player }) {
  return (
    <>
      <h2>Doações por período</h2>
      <Link to={"/membros/doacoes?membro=" + encodeURIComponent(p.tag)}>
        Consultar últimas 6 semanas →
      </Link>
      <p className="lede">
        O contador é o valor informado pelo jogo no horário da coleta.
        Doações observadas são diferenças entre coletas, considerando resets;
        não representam o total exato da semana. Lacunas podem ocultar doações.
      </p>
      <Table
        headers={[
          "Semana",
          "Contador coletado",
          "Doações observadas",
          "Snapshots",
          "Resets detectados",
        ]}
      >
        {p.donations.map((d) => (
          <tr key={d.week}>
            <td>{date(d.week)}</td>
            <td>
              <MetricView compact name="Contador do jogo" metric={d.lastCounter} />
              <small>{d.counterCapturedAt ? `Coleta: ${dateTime(d.counterCapturedAt)}` : "Horário de coleta indisponível"}</small>
            </td>
            <td>
              <MetricView compact name="Doações observadas" metric={d.observedDonations} />
              <small>{d.observedDonations.incompletePeriod ? "Cobertura incompleta · total exato desconhecido" : "Consulte a cobertura nas evidências"}</small>
            </td>
            <td>{d.snapshots}</td>
            <td>{d.detectedResets}</td>
          </tr>
        ))}
      </Table>
      {!p.donations.length && (
        <Empty>Dados insuficientes: aguardando snapshots comparáveis.</Empty>
      )}
    </>
  );
}

function DonationComparison({
  week,
  players,
  maxWeek,
}: {
  week: string;
  players: Player[];
  maxWeek: string;
}) {
  const [other, setOther] = useState(shiftWeek(week, -1));
  const query = useApi<Report>("/analytics?week=" + other);
  return (
    <section aria-label="Comparação de doações">
      <div className="toolbar">
        <label>
          Comparar com a semana de
          <input
            type="date"
            aria-label="Semana de comparação"
            value={other}
            max={maxWeek}
            onChange={(e) => {
              const normalized = mondayOf(e.target.value);
              if (normalized) setOther(normalized);
            }}
          />
        </label>
      </div>
      <p className="muted">
        Compara os membros da seleção acima. A diferença é entre valores
        observados, não comprova aumento ou queda real quando a cobertura das
        coletas é diferente. Ausência de registro não vira zero.
      </p>
      <QueryState query={query}>
        {query.data && (
          <Table
            headers={[
              "Membro",
              "Doações · " + date(other),
              "Doações · " + date(week),
              "Diferença observada",
            ]}
          >
            {players.map((p) => {
              const previous = query.data!.players.find(
                (row) => row.tag === p.tag,
              )?.metrics.weeklyDonations;
              const before = previous ? num(previous) : null;
              const after = num(p.metrics.weeklyDonations);
              const delta =
                before === null || after === null ? null : after - before;
              return (
                <tr key={p.tag}>
                  <td>
                    <Person player={p} week={week} />
                  </td>
                  <td>
                    {previous ? (
                      <MetricView
                        compact
                        name="Doações na semana comparada"
                        metric={previous}
                      />
                    ) : (
                      <span>Sem registro nessa semana</span>
                    )}
                  </td>
                  <td>
                    <MetricView
                      compact
                      name="Doações na semana selecionada"
                      metric={p.metrics.weeklyDonations}
                    />
                  </td>
                  <td>
                    {delta === null
                      ? "Sem dados para comparar"
                      : (delta > 0 ? "+" : "") + format(delta)}
                    <small>Totais observados / cobertura parcial</small>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </QueryState>
    </section>
  );
}
