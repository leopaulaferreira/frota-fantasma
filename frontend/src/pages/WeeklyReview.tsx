import { collectionAge } from "../lib/dataContext";
import { mondayOf } from "../lib/weeks";
import { backOnTarget, twoClosedBelow, closedAndLiveBelow } from "../lib/weeklyReview";
import { WeeklyDecision } from "../components/WeeklyDecision";
import { Fragment, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useAdmin } from "../lib/auth";
import { api, ApiError, useApi, date, format, tagPath, type Player } from "../lib/api";
import { type ActiveNotes, type LeaderNote } from "../lib/leadership";
import {
  type WeeklyReviewReport,
  type WeeklyReviewMember,
  reviewStatuses,
  decisionLabels,
  decisionPending,
  type ReviewDecision,
  saoPauloTime,
  offlineDuration,
  observedOfflineSeconds,
  reviewOrder,
  participationGroups,
} from "../lib/weeklyReview";
import { Heading, QueryState, Empty } from "../components/ui";
import { NoteText } from "../components/LeaderNotes";

export function WeeklyReview() {
  return useAdmin() ? (
    <PrivateWeeklyReview />
  ) : (
    <>
      <Heading title="Revisão semanal" />
      <p>Esta revisão e as justificativas são reservadas à liderança.</p>
    </>
  );
}
const criterionGroups = [
  {
    label: "Guerras encerradas",
    options: [
      ["recovered", "Voltou à meta"],
      ["twoBelow", "Duas guerras abaixo da meta"],
      ["two", "Duas guerras com zero ataques"],
    ],
  },
  {
    label: "Corrida do recorte",
    options: [
      ["points", "Abaixo da meta de pontos"],
      ["zero", "Zero pontos"],
      ["decks", "Nenhum deck usado nesta semana"],
      ["closedLive", "Encerrada + atual abaixo · prévia"],
    ],
  },
  {
    label: "Atividade, vínculo e doações",
    options: [
      ["offline", "Dias offline acima do limite"],
      ["new", "Novatos (menos de 14 dias observados)"],
      ["donations", "Doações abaixo da meta"],
      ["zeroDonations", "Zero doações nas últimas duas semanas completas"],
    ],
  },
  {
    label: "Decisões da liderança",
    options: [
      ["wait", "Aguardando justificativa"],
      ["reviewed", "Revisados"],
      ["dismissed", "Dispensados"],
    ],
  },
];
const columnLabels = {
  name: "Jogador", previous: "Última encerrada", older: "Penúltima encerrada",
  points: "Atual · parcial", decks: "Decks", donations: "Doações", tenure: "Tempo no clã",
  offline: "Dias offline", group: "Situação", eligibility: "Vínculo", decision: "Andamento",
  counter: "Contador de doações", olderDonations: "Penúltima semana",
} as const;
type ReviewColumn = keyof typeof columnLabels;
function reviewColumns(criterion: string): ReviewColumn[] {
  switch (criterion) {
    case "recovered": return ["name","older","previous","decision"];
    case "two": case "twoBelow": return ["name","older","previous","eligibility","decision"];
    case "points": case "zero": case "closedLive": return ["name","previous","points","decks","decision"];
    case "decks": return ["name","decks","points","decision"];
    case "zeroDonations": return ["name","olderDonations","donations","decision"];
    case "donations": return ["name","counter","decision"];
    case "offline": return ["name","offline","decision"];
    case "new": return ["name","tenure","decision"];
    case "reviewed": case "dismissed": case "wait": return ["name","decision","group"];
    default: return ["name","previous","points","decks","donations","tenure","offline","group"];
  }
}
function PrivateWeeklyReview() {
  const [params, setParams] = useSearchParams();
  const week = mondayOf(params.get("week") || "");
  function selectWeek(day: string) {
    const monday = mondayOf(day);
    const next = new URLSearchParams(params);
    if (monday) next.set("week", monday);
    else next.delete("week");
    setParams(next);
    setNotice("");
    setProgress("");
    setFilter("");
  }
  const [filter, setFilter] = useState("");
  const [warCount, setWarCount] = useState(4);
  const [expanded, setExpanded] = useState<string | null>(() => params.get("membro"));
  const [sort, setSort] = useState("priority");
  const [descending, setDescending] = useState(false);
  const [search, setSearch] = useState(() => params.get("membro") || "");
  const [justified, setJustified] = useState(false);
  const [progress, setProgress] = useState("");
  const [criterion, setCriterion] = useState(() => params.get("criterio") === "zeroDonations" ? "zeroDonations" : "");
  const [requireEligible, setRequireEligible] = useState(false);
  const [donationTarget, setDonationTarget] = useState("");
  const [offlineTarget, setOfflineTarget] = useState("5");
  const [notice, setNotice] = useState("");
  const q = useApi<WeeklyReviewReport>(
    "/leadership/weekly-review" +
      (week ? `?week=${encodeURIComponent(week)}` : ""),
    60000,
  );
  const notes = useApi<ActiveNotes>("/leadership/notes/active", 60000);
  const r = q.data;
  const matchesRule = (p: WeeklyReviewMember) => {
    switch (criterion) {
      case "points":
        return p.belowPoints;
      case "zero":
        return !!r?.membersFresh && p.points === 0;
      case "decks":
        return !!r?.membersFresh && p.decksUsed === 0;
      case "two":
        return !!p.participation?.twoZero;
      case "recovered":
        return !!r && backOnTarget(p, r.pointsTarget);
      case "twoBelow":
        return twoClosedBelow(p, r?.pointsTarget ?? 1600) && (!requireEligible || !!p.participation?.twoBelow);
      case "closedLive":
        return !!r && closedAndLiveBelow(p, r);
      case "zeroDonations":
        return !!p.participation?.twoZeroDonations;
      case "new":
        return !!p.participation?.newcomer;
      case "wait":
        return history(p.tag)[0]?.action === "WAIT";
      case "reviewed":
        return !!decisions.data && !decisionPending(history(p.tag)[0]);
      case "dismissed":
        return history(p.tag)[0]?.action === "DISMISS";
      case "offline":
        return (
          !!r?.membersFresh &&
          offlineTarget !== "" &&
          Number(offlineTarget) >= 0 &&
          p.offlineSeconds !== null &&
          p.offlineSeconds > Number(offlineTarget) * 86400
        );
      case "donations":
        return (
          donationTarget !== "" &&
          Number(donationTarget) >= 0 &&
          p.donations != null &&
          p.donations < Number(donationTarget)
        );
      default:
        return true;
    }
  };
  const decisions = useQuery({
    queryKey: ["weekly-review-decisions", r?.week],
    queryFn: () =>
      api<ReviewDecision[]>(
        "/leadership/weekly-review/decisions?week=" + r!.week,
      ),
    retry: (count, error) =>
      count < 1 && (!(error instanceof ApiError) || error.status >= 500),
    enabled: !!r,
    refetchInterval: 60000,
  });
  const history = (tag: string) =>
    decisions.data?.filter((d) => d.playerTag === tag) || [];
  const matchesProgress = (tag: string) =>
    !progress ||
    (!!decisions.data &&
      (progress === "pending"
        ? decisionPending(history(tag)[0])
        : !decisionPending(history(tag)[0])));
  const activeNotes = (tag: string) =>
    notes.data?.notes.filter(
      (n) => n.playerTag === tag && n.status === "ACTIVE",
    ) || [];
  function changeCriterion(value: string) {
    setCriterion(value);
    setRequireEligible(false);
    setSort("priority");
    setDescending(false);
  }
  const activeFilters = [
    {key:"search", label:search.trim(), clear:()=>setSearch("")},
    {key:"progress", label:progress === "pending" ? "Pendentes" : progress === "done" ? "Avaliados" : "", clear:()=>setProgress("")},
    {key:"group", label:participationGroups[filter as keyof typeof participationGroups], clear:()=>setFilter("")},
    {key:"criterion", label:criterionGroups.flatMap(g=>g.options).find(([key])=>key===criterion)?.[1], clear:()=>changeCriterion("")},
    {key:"eligible", label:requireEligible ? "Vínculo comprovado nas duas" : "", clear:()=>setRequireEligible(false)},
    {key:"notes", label:justified ? "Com justificativa vigente" : "", clear:()=>setJustified(false)},
  ].filter(item=>item.label);
  const columns = reviewColumns(criterion);
  const matchingMembers =
    r?.members
      .filter(
        (p) =>
          matchesProgress(p.tag) &&
          matchesRule(p) &&
          (p.name + p.tag)
            .toLocaleLowerCase("pt-BR")
            .includes(search.trim().toLocaleLowerCase("pt-BR")) &&
          (!justified ||
            activeNotes(p.tag).some((n) => n.kind === "JUSTIFICATION")),
      ) ?? [];
  const rows = matchingMembers
      .filter(p => !filter || p.participation?.group === filter)
      .sort((a, b) => {
        const value = (p: WeeklyReviewMember): number | string | null => {
          switch (sort) {
            case "name":
              return p.name;
            case "older": case "previous": {
              const war = p.participation?.wars[sort === "older" ? 1 : 0];
              return (criterion === "two" ? war?.decks : war?.points) ?? null;
            }
            case "counter": return p.donations ?? null;
            case "olderDonations": return p.participation?.donationWeeks[2]?.observed ?? null;
            case "points":
              return p.points;
            case "decks":
              return p.decksUsed;
            case "donations":
              return p.participation?.donationWeeks[1]?.observed ?? null;
            case "tenure":
              return p.participation?.tenureDays ?? null;
            case "offline":
              return p.offlineSeconds;
            case "group":
              return p.participation?.group ?? null;
            default:
              return null;
          }
        };
        if (sort === "priority") return reviewOrder(a, b);
        const x = value(a),
          y = value(b);
        if (x === null || y === null)
          return x === y ? a.tag.localeCompare(b.tag) : x === null ? 1 : -1;
        return (
          (typeof x === "string" && typeof y === "string"
            ? x.localeCompare(y)
            : Number(x) - Number(y)) * (descending ? -1 : 1) ||
          a.tag.localeCompare(b.tag)
        );
      });
  return (
    <div className="weekly-review-page">
      <header className="weekly-review-head panel">
        <div className="review-heading">
          <h1>Revisão semanal</h1>
          <Link to="/operacoes">Ver coletas →</Link>
        </div>
        <div className="review-week-controls">
          <label>
            Semana da revisão (segunda-feira)
            <input
              type="date"
              aria-label="Semana da revisão"
              value={week || r?.week || ""}
              onChange={(e) => selectWeek(e.target.value)}
            />
          </label>
          <button
            onClick={() => selectWeek(new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }))}
          >
            Semana atual
          </button>
          <button
            onClick={() => {
              q.refetch();
              notes.refetch();
              decisions.refetch();
            }}
          >
            Recarregar lista
          </button>
        </div>
      </header>
      <QueryState query={q}>
        {r && (
          <>
            <div className="review-deadline">
              <strong>
                {r.phase === "LIVE"
                  ? "Prévia em atualização"
                  : "Recorte de domingo às 22h"}{" "}
                · semana de {date(r.week)}
              </strong>
              <div className="review-source-times">
                <span>
                  Elenco <b>{saoPauloTime(r.membersCapturedAt)}</b>
                </span>
                <span>
                  Corrida <b>{saoPauloTime(r.riverCapturedAt)}</b>
                </span>
                <small>Horários de São Paulo</small>
                {(!r.membersFresh || !r.riverFresh || !r.rosterComplete) && (
                  <details className="review-collection-note">
                    <summary>Coleta incompleta</summary>
                    <ul>
                      {!r.rosterComplete && <li>Elenco incompleto.</li>}
                      {!r.membersFresh && <li>Elenco sem coleta válida na última hora do recorte.</li>}
                      {!r.riverFresh && <li>Corrida sem coleta válida na última hora do recorte.</li>}
                      <li>Dados ausentes ficam sem pontuação.</li>
                    </ul>
                  </details>
                )}
              </div>
              <details className="review-help">
                <summary>Como funciona a revisão</summary>
                <p>
                  Horário de revisão: {saoPauloTime(r.deadline)} (SP).{" "}
                  {r.phase === "LIVE"
                    ? "Os pontos ainda podem aumentar até esse horário."
                    : "Este recorte usa as capturas feitas até esse horário."}
                </p>
                <p>
                  Elenco, atividade e doações ·{" "}
                  {collectionAge(r.membersCapturedAt, r.cutoff)}. Corrida,
                  pontos e decks · {collectionAge(r.riverCapturedAt, r.cutoff)}.
                </p>
                <p>
                  Coletas reforçadas a cada 5 minutos no domingo, das 18h às
                  21h55, e uma tentativa às 21h59. O sistema precisa estar
                  ligado e com acesso à API. Este recorte serve à decisão do
                  líder e não confirma o encerramento oficial da guerra.
                </p>
                <small>
                  O painel consulta os dados a cada minuto. De segunda a quarta, a página abre
                  na última revisão encerrada. Use “Semana atual” para acompanhar as coletas desta semana.
                </small>
                <p>
                  Quem fez exatamente 1.600 pontos ou está há exatamente 5 dias
                  offline não aciona o respectivo critério. A inatividade é
                  medida na captura. A lista começa pelos zerados, depois pelos
                  membros abaixo da meta em ordem crescente de decks usados. Os
                  demais aparecem em seguida. Dados desconhecidos não equivalem
                  a zero.
                </p>
              </details>
            </div>
            {!r.collectionEnabled && (
              <p role="alert" className="error">
                A coleta automática está desativada. Ative-a ou use “Atualizar
                dados” antes do horário de revisão.
              </p>
            )}
            <div
              className="prospect-summary"
              aria-label="Resumo da revisão semanal"
            >
              {Object.entries(participationGroups).map(([key, label]) => (
                <button
                  key={key}
                  className={filter === key ? "selected" : ""}
                  aria-pressed={filter === key}
                  onClick={() => setFilter(filter === key ? "" : key)}
                >
                  <strong>
                    {
                      matchingMembers.filter((p) => p.participation?.group === key)
                        .length
                    }
                  </strong>
                  {label}
                </button>
              ))}
            </div>
            {decisions.error && (
              <p role="alert" className="error">
                Não foi possível carregar as decisões.{" "}
                <button onClick={() => decisions.refetch()}>
                  Recarregar decisões
                </button>
              </p>
            )}
            {notice && <p role="status">{notice}</p>}
            <section className="review-filterbar panel" aria-label="Filtros da revisão">
              <div className="review-filter-main">
                <label>Buscar membro
              <input
                aria-label="Buscar na revisão"
                placeholder="Nome ou tag…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
                </label>
              <label>
                Andamento
                <select
                  aria-label="Filtrar andamento"
                  value={progress}
                  disabled={!decisions.data}
                  onChange={(e) => setProgress(e.target.value)}
                >
                  <option value="">Pendentes e avaliados</option>
                  <option value="pending">Pendentes</option>
                  <option value="done">Avaliados</option>
                </select>
              </label>
              <label>
                Critério de revisão
                <select
                  value={criterion}
                  onChange={(e) => changeCriterion(e.target.value)}
                >
                  <option value="">Todos os critérios</option>
                  {criterionGroups.map(group => <optgroup key={group.label} label={group.label}>
                    {group.options.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
                  </optgroup>)}
                </select>
              </label>
              {criterion === "twoBelow" && <label className="check">
                <input type="checkbox" checked={requireEligible} onChange={e => setRequireEligible(e.target.checked)} />
                Exigir vínculo comprovado nas duas
              </label>}
              {criterion === "offline" && (
                <label>
                  Limite de dias offline
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={offlineTarget}
                    onChange={(e) => setOfflineTarget(e.target.value)}
                  />
                </label>
              )}
              {criterion === "donations" && (
                <label>
                  Meta semanal de doações
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Informe a meta"
                    value={donationTarget}
                    onChange={(e) => setDonationTarget(e.target.value)}
                  />
                </label>
              )}
              </div>
              <div className="review-filter-extra">
              <select
                aria-label="Filtrar revisão"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">Todos os membros do recorte</option>
                {Object.entries(participationGroups).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <label className="check">
                <input
                  type="checkbox"
                  checked={justified}
                  disabled={!notes.data}
                  onChange={(e) => setJustified(e.target.checked)}
                />
                Com justificativa vigente
              </label>
              <button
                onClick={() => {
                  changeCriterion("");
                  setSearch("");
                  setFilter("");
                  setJustified(false);
                  setProgress("");
                }}
              >
                Mostrar todos
              </button>
              </div>
              {activeFilters.length > 0 && <div className="review-active" aria-label="Filtros ativos">
                {activeFilters.map(item => <button key={item.key} aria-label={`Remover filtro: ${item.label}`} onClick={item.clear}>{item.label} ×</button>)}
              </div>}
            </section>
            {((!r.membersFresh && ["offline", "donations"].includes(criterion)) ||
              ((!r.membersFresh || !r.riverFresh) && ["points", "zero", "decks", "closedLive"].includes(criterion))) && (
              <p className="callout" role="status">
                Este critério exige uma coleta válida na última hora antes do recorte.
                Para consultar o histórico disponível, selecione “Duas guerras abaixo da meta”.
              </p>
            )}
            {criterion === "donations" && (
              <p className="muted">
                Contador de doações na captura do elenco, não o total
                reconstruído por diferenças. Informe a meta; dados desconhecidos
                não entram como zero.
              </p>
            )}
            {criterion === "recovered" && <p className="muted">
              Abaixo de {format(r.pointsTarget)} pontos na penúltima guerra oficial e na meta ou acima dela na última.
            </p>}
            {(criterion === "two" || criterion === "twoBelow") && (
              <p className="muted">
                Filtro das duas últimas guerras oficiais disponíveis no recorte.
                Resultados registrados não confirmam disponibilidade integral de
                ataques. Ausência de registro nunca vira zero.
              </p>
            )}
            {criterion === "closedLive" && (
              <p className="callout">
                Prévia: última guerra publicada nesta semana + captura atual
                atualizada. A pontuação atual pode aumentar. Não são duas
                guerras encerradas nem uma reincidência confirmada.
              </p>
            )}
            {criterion === "zeroDonations" && (
              <p className="muted">
                Exige duas semanas completas com contadores zero, sem reset ou
                reingresso e cobertura de no máximo uma hora entre capturas.
                Lacunas não contam como zero.
              </p>
            )}
            {notes.error && (
              <p role="alert" className="error">
                Não foi possível consultar as justificativas.{" "}
                <button onClick={() => notes.refetch()}>
                  Tentar novamente
                </button>
              </p>
            )}
            <p role="status">
              {rows.length} membros nesta seleção · {r.members.length} no elenco
              do recorte.{" "}
              {decisions.data ? (
                <span>
                  {
                    r.members.filter((p) => decisionPending(history(p.tag)[0]))
                      .length
                  }{" "}
                  pendentes ·{" "}
                  {
                    r.members.filter((p) => !decisionPending(history(p.tag)[0]))
                      .length
                  }{" "}
                  avaliados no elenco da semana
                </span>
              ) : (
                <span>Andamento indisponível até carregar as decisões.</span>
              )}

            </p>
            <div className="table-scroll review-table" data-focused={!!criterion}>
              <table>
                <caption>
                  Revisão individual · resultados oficiais e captura parcial
                  identificados separadamente
                </caption>
                <thead>
                  <tr>
                    {columns.map(key => key === "eligibility" || key === "decision" ?
                      <th scope="col" key={key}>{columnLabels[key]}</th> : (
                      <th
                        key={key}
                        aria-sort={
                          sort === key
                            ? descending
                              ? "descending"
                              : "ascending"
                            : "none"
                        }
                      >
                        <button
                          onClick={() => {
                            setSort(key);
                            setDescending(sort === key ? !descending : false);
                          }}
                        >
                          {columnLabels[key]}
                          {sort === key ? (descending ? " ↓" : " ↑") : " ↕"}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p, i) => (
                    <Fragment key={r.week + p.tag}>
                      <tr className="review-member-row">
                        <td className="review-identity">
                          <button
                            className="review-name"
                            aria-expanded={expanded === p.tag}
                            aria-controls={"review-" + i}
                            onClick={() =>
                              setExpanded(expanded === p.tag ? null : p.tag)
                            }
                          >
                            {i + 1}. {p.name}
                          </button>
                          <small>{p.tag}</small>
                        </td>
                        {columns.slice(1).map(column => <td key={column}>
                          <ReviewEvidence column={column} member={p} decksOnly={criterion === "two"}
                            decision={!decisions.data ? "Decisão indisponível" : decisionLabels[history(p.tag)[0]?.action] ?? "Pendente"} />
                        </td>)}
                      </tr>
                      {expanded === p.tag && (
                        <tr id={"review-" + i}>
                          <td
                            colSpan={columns.length}
                          >
                            <ReviewMember
                              player={p}
                              position={i + 1}
                              report={r}
                              warCount={warCount}
                              onWarCountChange={setWarCount}
                              notes={activeNotes(p.tag)}
                              notesAvailable={!!notes.data}
                              decisions={history(p.tag)}
                              decisionsAvailable={!!decisions.data}
                              onSaved={setNotice}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              onClick={() => {
                setSort("priority");
                setDescending(false);
              }}
            >
              Restaurar ordem: zerados e decks crescentes
            </button>
            {!rows.length && (
              <Empty>
                {!r.members.length
                  ? "Sem elenco coletado para este recorte. Consulte as coletas."
                  : progress
                    ? "Nenhum membro corresponde ao andamento e aos demais filtros selecionados."
                    : filter === "PRIORITY"
                      ? "Nenhum sinal confirmado nesta seleção. Confira também o grupo de dados pendentes e as fontes acima."
                      : "Nenhum membro nesta seleção."}
              </Empty>
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}
function ReviewEvidence({column,member:p,decksOnly,decision}:{
  column:ReviewColumn; member:WeeklyReviewMember; decksOnly:boolean; decision:string;
}) {
  const context = p.participation;
  switch(column) {
    case "older": case "previous": {
      const war = context?.wars[column === "older" ? 1 : 0];
      return <><ReviewValue value={decksOnly ? war?.decks : war?.points} unit={decksOnly ? "decks" : "pts"}/>
        <small>{war ? "Oficial · " + date(war.publishedAt) : "Sem histórico"}</small></>;
    }
    case "points": return <><ReviewValue value={p.points} unit="pts"/><small>Captura parcial</small></>;
    case "decks": return <><ReviewValue value={p.decksUsed}/><small>Anterior: {format(context?.wars[0]?.decks ?? null)}</small></>;
    case "olderDonations": case "donations": {
      const d = context?.donationWeeks[column === "olderDonations" ? 2 : 1];
      return <><ReviewValue value={d?.observed}/><small>{d ? date(d.week) : "Sem registro"} · {d?.complete ? "cobertura observada" : "cobertura insuficiente"}</small></>;
    }
    case "counter": return <><ReviewValue value={p.donations}/><small>Na captura do elenco</small></>;
    case "tenure": return <><ReviewValue value={context?.tenureDays} unit="dias"/><small>{context?.rejoined ? "Reingresso" : context?.newcomer ? "Novato · " + context.tenureBasis : context?.tenureBasis}</small></>;
    case "offline": return <span className="review-activity">{offlineDuration(p.offlineSeconds)}</span>;
    case "eligibility": return (decksOnly ? context?.twoZero : context?.twoBelow)
      ? "Vínculo elegível nas duas" : "Conferir vínculo e disponibilidade";
    case "decision": return decision;
    case "group": return <><span className={"review-status " + (context?.group === "PRIORITY" ? "warn" : "")}>{context ? participationGroups[context.group] : "Dados insuficientes"}</span><small>{decision}</small></>;
    default: return null;
  }
}

function LatestActivity({tag}: {tag: string}) {
  const [open, setOpen] = useState(false);
  return <details className="review-help" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Ver atividade atual</summary>
    {open && <ActivityReading tag={tag} />}
  </details>;
}

function ActivityReading({tag}: {tag: string}) {
  const query = useApi<Player>("/analytics/players/" + tagPath(tag), 60000);
  const player = query.data;
  const activity = player?.metrics.lastKnownActivity;
  return <QueryState query={query}>
    {player && <section aria-label={"Última leitura de " + player.name}>
      <b>{offlineDuration(observedOfflineSeconds(player))}</b>
      <p>Última atividade · {saoPauloTime(typeof activity?.value === "string" ? activity.value : null)}</p>
      <p>Coleta do elenco · {saoPauloTime(activity?.period.from ?? null)} (SP)</p>
      {!player.currentMember && <small>Última leitura como membro do clã.</small>}
    </section>}
  </QueryState>;
}

function ReviewMember({
  player: p,
  position,
  warCount,
  onWarCountChange,
  report,
  notes,
  notesAvailable,
  decisions,
  decisionsAvailable,
  onSaved,
}: {
  player: WeeklyReviewMember;
  position: number;
  warCount: number;
  onWarCountChange: (count: number) => void;
  report: WeeklyReviewReport;
  notes: LeaderNote[];
  notesAvailable: boolean;
  decisions: ReviewDecision[];
  decisionsAvailable: boolean;
  onSaved: (message: string) => void;
}) {
  const wars = p.participation?.wars.slice(0, warCount) ?? [];
  const pointsRead = wars.filter(war => war.points !== null);
  const decksRead = wars.filter(war => war.decks !== null);
  const pointsOnTarget = wars.filter(war => war.points !== null && war.points >= report.pointsTarget).length;
  const fullDecks = wars.filter(war => war.decks === 16).length;
  const justifications = notes.filter((n) => n.kind === "JUSTIFICATION");
  const reasons = [
    p.belowPoints ? "Abaixo de 1.600 pontos" : "",
    p.offlineExceeded ? "Mais de 5 dias offline" : "",
  ].filter(Boolean);
  return (
    <details open className="prospect-card weekly-review-member">
      <summary className="prospect-row-summary">
        <span className="prospect-position">{position}º</span>
        <span className="prospect-row-copy">
          <span className="prospect-row-title">
            <strong>{p.name}</strong>
            <span
              className={`badge ${p.status === "REVIEW" ? "warn" : p.status === "CLEAR" ? "good" : ""}`}
            >
              {justifications.length
                ? "Tem justificativa"
                : p.participation
                  ? participationGroups[p.participation.group]
                  : reviewStatuses[p.status]}
            </span>
          </span>
          <span className="prospect-row-stats">
            {decisionsAvailable
              ? decisions[0]
                ? decisionLabels[decisions[0].action]
                : "Pendente"
              : "Decisão não carregada"}{" "}
            ·{" "}
            {p.points === null
              ? "Pontos desconhecidos"
              : `${format(p.points)} pontos`}{" "}
            · Decks: {format(p.decksUsed)} · Doações:{" "}
            {format(p.donations ?? null)}· Offline:{" "}
            {offlineDuration(p.offlineSeconds)}
            {reasons.length ? " · " + reasons.join(" e ") : ""}
          </span>
        </span>
        <span className="prospect-expand" aria-hidden="true">
          ⌄
        </span>
      </summary>
      <div className="prospect-card-content">
        <h3>
          {p.name} · {p.tag}
        </h3>
        <p>
          <strong>
            {p.participation
              ? participationGroups[p.participation.group]
              : reviewStatuses[p.status]}
          </strong>{" "}
          · Cargo no recorte:{" "}
          {(
            {
              member: "Membro",
              elder: "Ancião",
              coLeader: "Colíder",
              leader: "Líder",
            } as Record<string, string>
          )[p.role] || p.role}
        </p>
        {reasons.length > 0 && (
          <ul>
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
        <div className="facts">
          <div>
            <small>Pontos nesta corrida</small>
            <strong>
              {p.points === null ? "Desconhecidos" : format(p.points)}
            </strong>
          </div>
          <div>
            <small>Decks usados</small>
            <strong>
              {p.decksUsed === null ? "Desconhecidos" : format(p.decksUsed)}
            </strong>
          </div>
          <div>
            <small>Doações na captura do elenco</small>
            <strong>
              {p.donations == null ? "Desconhecidas" : format(p.donations)}
            </strong>
          </div>
          <div>
            <small>Tempo offline na captura</small>
            <b>{offlineDuration(p.offlineSeconds)}</b>
            <LatestActivity key={p.tag} tag={p.tag} />
          </div>
          <div>
            <small>Última atividade oficial</small>
            <b>{saoPauloTime(p.lastSeen)}</b>
          </div>
        </div>
        {p.missingEvidence.length > 0 && (
          <div className="callout">
            <strong>Evidências pendentes</strong>
            <ul>
              {p.missingEvidence.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="muted">
          Associação observada desde{" "}
          {p.observedSince
            ? saoPauloTime(p.observedSince)
            : "data desconhecida"}
          . A primeira observação não comprova ingresso real. Confira se o
          membro entrou durante a guerra ou avisou uma ausência.
        </p>
        {p.participation && (
          <section className="review-evidence">
            <h3>Participação e reincidência</h3>
            <ul>
              {p.participation.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <p>
              Média para a revisão: {format(p.participation.averageFour)} ·{" "}
              {p.participation.warsConsidered}/4 guerras com pontos ·{" "}
              {p.participation.belowTarget} abaixo de 1.600 ·{" "}
              {p.participation.consecutiveZeroAttacks} seguidas sem ataques.{" "}
              {p.participation.trend}.
            </p>
            <div className="toolbar">
              <h3>Histórico oficial disponível até o recorte</h3>
              <div className="ladder-period-options" role="group" aria-label="Guerras encerradas no histórico">
                {[2, 4, 6].map(count => (
                  <button key={count} type="button" aria-pressed={warCount === count}
                    onClick={() => onWarCountChange(count)}>{count} guerras</button>
                ))}
              </div>
            </div>
            {wars.length > 0 ? <>
              <p aria-live="polite">
                {pointsRead.length ? `Meta de ${format(report.pointsTarget)} pontos em ${pointsOnTarget} de ${pointsRead.length} com leitura` : "Pontos sem leitura"}
                {" · "}
                {decksRead.length ? `16 decks em ${fullDecks} de ${decksRead.length} com leitura` : "Decks sem leitura"}.
                {wars.length < warCount && ` Histórico disponível: ${wars.length} de ${warCount} guerras.`}
              </p>
              <div className="table-scroll">
                <table aria-label="Guerras encerradas do membro">
                  <thead>
                    <tr>
                      <th>Publicação</th>
                      <th>Pontos</th>
                      <th>Decks</th>
                      <th>Contexto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wars.map((w) => (
                      <tr key={w.id}>
                        <td>
                          {date(w.publishedAt)}
                          <small>Oficial</small>
                        </td>
                        <td>{w.points === null ? "Sem leitura" : format(w.points)}</td>
                        <td>{w.decks === null ? "Sem leitura" : format(w.decks)}</td>
                        <td>
                          {w.reason}
                          <small>Capturado: {saoPauloTime(w.capturedAt)}</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </> : <p>Sem guerras oficiais disponíveis até este recorte.</p>}
            <h3>Histórico de doações</h3>
            <p>
              Quatro semanas completas: {format(p.participation.totalFourWeeks)}{" "}
              observadas ·{" "}
              {p.participation.donationCoverageComplete
                ? "Cobertura observacional completa"
                : "Cobertura incompleta; não representa total exato"}{" "}
              · {p.participation.zeroDonationWeeks} semanas com zero confirmado
              pelas capturas.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Semana</th>
                    <th>Observadas</th>
                    <th>Último contador</th>
                    <th>Cobertura</th>
                  </tr>
                </thead>
                <tbody>
                  {p.participation.donationWeeks.map((d) => (
                    <tr key={d.week}>
                      <td>{date(d.week)}</td>
                      <td>{format(d.observed)}</td>
                      <td>{format(d.lastCounter)}</td>
                      <td>
                        {d.samples} capturas · {d.resets} resets ·{" "}
                        {d.zeroConfirmed
                          ? "Zero confirmado nas capturas"
                          : d.complete
                            ? "Cobertura observada"
                            : "Dados parciais/insuficientes"}
                        <small>{d.reason}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3>Entrada, saída e reingressos</h3>
            <p>
              {p.participation.tenureBasis}. Tempo observado não comprova data
              real de entrada nem todos os ataques disponíveis.
            </p>
            <ul>
              {p.participation.events.map((e, i) => (
                <li key={i}>
                  {(
                    {
                      JOIN: "Entrada",
                      LEAVE: "Saída",
                      BASELINE: "Primeira observação",
                      ROLE_CHANGE: "Mudança de cargo",
                    } as Record<string, string>
                  )[e.type] || e.type}{" "}
                  · {saoPauloTime(e.at)}
                </li>
              ))}
            </ul>
          </section>
        )}
        {decisionsAvailable ? (
          <WeeklyDecision
            tag={p.tag}
            week={report.week}
            history={decisions}
            onSaved={onSaved}
          />
        ) : (
          <p>
            Carregue as decisões para registrar uma avaliação com segurança.
          </p>
        )}
        <h3>Justificativas e contexto vigentes hoje</h3>
        <p className="muted">
          As notas abaixo são atuais, inclusive ao consultar semanas passadas.
          Uma justificativa ajuda na sua decisão e mantém os sinais visíveis.
        </p>
        {!notesAvailable ? (
          <p>Justificativas ainda não disponíveis.</p>
        ) : notes.length ? (
          notes.map((n) => <NoteText key={n.id} note={n} />)
        ) : (
          <p>Nenhuma anotação vigente registrada.</p>
        )}
        <details>
          <summary>Registrar justificativa para esta revisão</summary>
          <JustificationForm tag={p.tag} week={report.week} />
        </details>
        <div className="prospect-card-footer">
          <Link to={`/membros/${tagPath(p.tag)}?tab=notas`}>
            Perfil, histórico e notas →
          </Link>
          <Link to="/guerras">Conferir guerras →</Link>
        </div>
      </div>
    </details>
  );
}
function JustificationForm({ tag, week }: { tag: string; week: string }) {
  const [body, setBody] = useState("");
  const [expires, setExpires] = useState("");
  const key = useRef(crypto.randomUUID());
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      api(`/leadership/players/${tagPath(tag)}/notes`, {
        requestKey: key.current,
        kind: "JUSTIFICATION",
        body: `Revisão semanal de ${date(week)}: ${body.trim()}`,
        expiresOn: expires || null,
        followUpOn: null,
      }),
    onSuccess: async () => {
      setBody("");
      setExpires("");
      key.current = crypto.randomUUID();
      await client.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("/leadership/"),
      });
    },
  });
  return (
    <form
      className="note-form"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <fieldset disabled={save.isPending}>
        <label>
          Motivo informado pelo membro
          <textarea
            required
            maxLength={1800}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              key.current = crypto.randomUUID();
              save.reset();
            }}
            placeholder="Ex.: avisou viagem; manter nesta semana e reavaliar no próximo domingo."
          />
        </label>
        <label>
          Justificativa válida até (opcional)
          <input
            type="date"
            value={expires}
            onChange={(e) => {
              setExpires(e.target.value);
              key.current = crypto.randomUUID();
              save.reset();
            }}
          />
        </label>
        <button disabled={!body.trim()}>
          {save.isPending ? "Salvando…" : "Salvar justificativa"}
        </button>
      </fieldset>
      {save.error && <p role="alert">{save.error.message}</p>}
      {save.isSuccess && (
        <p role="status">Justificativa registrada no histórico do membro.</p>
      )}
    </form>
  );
}

function ReviewValue({
  value,
  unit = "",
}: {
  value: number | null | undefined;
  unit?: string;
}) {
  return (
    <strong
      className="review-number"
      aria-label={value == null ? "Dado não disponível" : undefined}
      title={value == null ? "Dado não disponível" : undefined}
    >
      {value == null ? "—" : format(value)}
      {value != null && unit && <span> {unit}</span>}
    </strong>
  );
}
