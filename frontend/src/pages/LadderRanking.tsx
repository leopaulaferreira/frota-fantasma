import { Check, Trophy } from "lucide-react";
import { cycleMessage, trajectory, type LegendaryOverview } from "../components/LegendaryAward";
import { Link } from "react-router-dom";
import { ApiError, date, useApi } from "../lib/api";
import { mondayOf, shiftWeek } from "../lib/weeks";

export type Climber = { tag: string; name: string; firstTrophies: number; lastTrophies: number; peakTrophies?: number | null };
export type IncompleteClimb = Omit<Climber, "firstTrophies" | "lastTrophies"> & { firstTrophies: number | null; lastTrophies: number | null };
type TableProps = { rows: Climber[]; unranked: IncompleteClimb[]; selectedTag: string; onSelect: (tag: string) => void; closing: boolean };
export type EligibilityFilter = { onlyEligible: boolean; setOnlyEligible: (checked: boolean) => void };
type WarCell = { medals: number | null; decks: number | null; status: string; highlight?: "goal" };
const number = new Intl.NumberFormat("pt-BR");

function Table({ rows, unranked, selectedTag, onSelect, closing, war, fallback }: TableProps & {
  war: Map<string, WarCell>; fallback: string;
}) {
  let position = 0;
  let previous: number | null = null;
  return <div className="table-scroll"><table>
    <thead><tr>{["Posição", "Membro", closing ? "Fechamento" : "Inicial", closing ? "Saldo atual" : "Final",
      "Variação", "Pico do período", "Medalhas", "Decks", "Fantasma Lendário"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
    <tbody>{[...rows, ...unranked].map((p, i) => {
      const gain = i < rows.length && p.lastTrophies != null && p.firstTrophies != null ? p.lastTrophies - p.firstTrophies : null;
      if (gain !== previous) position = i + 1;
      previous = gain;
      const entry = war.get(p.tag);
      return <tr key={p.tag} className={entry?.highlight && `ladder-${entry.highlight}`} aria-current={p.tag === selectedTag ? "true" : undefined}>
        <td>{gain == null ? "—" : position + "º"}</td>
        <th scope="row"><button className="climb-link" aria-label={`Ver trajetória de ${p.name}`} onClick={() => onSelect(p.tag)}>{p.name} ↗</button></th>
        <td>{p.firstTrophies == null ? "—" : number.format(p.firstTrophies)}</td><td>{p.lastTrophies == null ? "—" : number.format(p.lastTrophies)}</td>
        <td>{gain == null ? "Sem comparação" : (gain > 0 ? "+" : "") + number.format(gain)}</td>
        <td>{p.peakTrophies == null ? "—" : number.format(p.peakTrophies)}</td>
        <td>{entry?.medals == null ? "—" : number.format(entry.medals)}</td>
        <td>{entry?.decks == null ? "—" : entry.decks + "/16"}</td>
        <td className="ladder-war-status"><span>
          {entry?.status ?? fallback}</span></td>
      </tr>;
    })}</tbody>
  </table></div>;
}

function useClosing(week?: string) {
  return useApi<LegendaryOverview>("/legendary-awards?" + (week ? "week=" + week : "page=0"), 60000);
}

export function ClosingWinnerCard({ week }: { week?: string }) {
  const q = useClosing(week);
  const result = q.data?.result;
  const winner = result?.candidates.find(c => c.tag === result.cycle.winnerTag);
  return <article className="panel">
    <span className="ladder-stat-label"><Trophy size={19} aria-hidden="true"/>Fantasma Lendário · fechamento</span>
    {winner && result
      ? <strong className="closing-winner-name">{winner.name}</strong>
      : <span>{q.isLoading ? "Carregando fechamento…" : q.isError ? "Fechamento indisponível." : cycleMessage(result)}</span>}
    {result && <small className="closing-winner-detail">
      {winner && winner.improvement != null && <Link to={trajectory(winner,result.cycle.week)}>+{number.format(winner.improvement)} troféus ↗</Link>}
      <span>{date(result.cycle.week)} · {result.cycle.official ? "Oficial" : "Experimental"}</span>
    </small>}
  </article>;
}

function ClosedRanking({ week, onlyEligible, setOnlyEligible, selectedTag }: EligibilityFilter & { week?: string; selectedTag: string }) {
  const q = useClosing(week);
  const result = q.data?.result;
  if (q.isLoading) return <p role="status">Carregando fechamento…</p>;
  if (q.isError) return <p role="alert">Fechamento indisponível.</p>;
  if (!result) return <p>Ainda não há fechamento registrado.</p>;
  const { cycle, candidates } = result;
  const complete = cycle.status === "COMPLETE";
  const visible = complete && onlyEligible ? candidates.filter(c => c.eligible) : candidates;
  const score = (n: number | null) => n == null ? "—" : number.format(n);
  return <>
    <p>Fechamento de {date(cycle.week)} · {cycle.official ? "Oficial" : "Experimental"} · Superação do recorde pessoal</p>
    {!cycle.winnerTag && <p className="muted">{cycleMessage(result)}</p>}
    {complete && <label className="check">
      <input type="checkbox" checked={onlyEligible} onChange={e => setOnlyEligible(e.target.checked)} />
      Somente elegíveis ao Fantasma Lendário
    </label>}
    {complete && onlyEligible && <p className="muted" role="status">{visible.length
      ? `Exibindo ${visible.length} de ${candidates.length} membros.`
      : "Nenhum membro foi elegível no fechamento."}</p>}
    {visible.length > 0 && <div className="table-scroll"><table>
      <thead><tr>{["Posição", "Membro", "Recorde anterior", "Troféus no fechamento", "Superação", "Medalhas", "Decks", "Fantasma Lendário"].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{visible.map(c => {
        const eligible = complete && c.eligible;
        const missed = complete && c.warMedals != null && c.decksUsed != null && (c.warMedals < 1600 || c.decksUsed !== 16);
        const status = eligible ? (c.tag === cycle.winnerTag ? "Vencedor" : "Elegível") : !complete
          ? (cycle.finalizedAt ? "Sem resultado" : "Apuração pendente") : missed ? "Meta não atingida" : "Fora da classificação";
        return <tr key={c.tag} className={eligible ? "ladder-eligible" : missed ? "ladder-missed" : undefined}
          aria-current={selectedTag === c.tag ? "true" : undefined}>
          <td>{eligible && c.position != null ? c.position + "º" : "—"}</td>
          <th scope="row"><Link to={trajectory(c,cycle.week)}>{c.name} ↗</Link></th>
          <td>{score(c.previousRecord)}</td><td>{score(c.trophies)}</td><td>{c.improvement != null && c.improvement > 0 && "+"}{score(c.improvement)}</td>
          <td>{score(c.warMedals)}</td><td>{c.decksUsed == null ? "—" : c.decksUsed + "/16"}</td>
          <td className="ladder-war-status"><span>{eligible && <Check size={14} aria-hidden="true"/>}{status}</span>
            {!eligible && c.reasons.length > 0 && <small>{c.reasons.join(" · ")}</small>}</td>
        </tr>;
      })}</tbody>
    </table></div>}
  </>;
}

type River = {
  snapshot: { capturedAt: string; periodIndex: number | null; periodType: string | null };
  race: { clan: { participants: { tag: string; fame: number | null; decksUsed: number | null }[] | null } | null };
};
const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" });
const localTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function CurrentRanking({ week, ...table }: TableProps & { week: string }) {
  const query = useApi<River>("/wars/current", 60000);
  const snapshot = query.data?.snapshot;
  const day = snapshot && localDay.format(new Date(snapshot.capturedAt));
  // The Sunday battle can still appear in Monday's first captures, before the game's reset.
  const battle = day && mondayOf(day) === week && snapshot?.periodIndex != null && snapshot.periodIndex >= 0
    && ["warday", "colosseum"].includes(snapshot.periodType?.toLowerCase() ?? "")
    && Date.parse(day) >= Date.parse(week) + (snapshot.periodIndex % 7) * 86400000;
  const entries = new Map<string, WarCell>();
  if (battle) for (const p of query.data?.race.clan?.participants ?? []) {
    const known = p.fame != null && p.decksUsed != null;
    const met = p.fame != null && p.fame >= 1600 && p.decksUsed === 16;
    entries.set(p.tag, { medals: p.fame, decks: p.decksUsed, highlight: met ? "goal" : undefined,
      status: !known ? "Leitura parcial" : met ? "Meta de guerra atingida" : "Meta ainda não atingida" });
  }
  const failed = query.isError && !(query.error instanceof ApiError && query.error.status === 404);
  return <>
    <p className="muted">Disputa de {date(shiftWeek(week, 1))} · {battle && snapshot
      ? `Parcial de ${localTime.format(new Date(snapshot.capturedAt))} (SP). A elegibilidade é confirmada no fechamento.`
      : failed ? "Falha ao consultar a corrida." : query.isLoading ? "Carregando a corrida…" : "Aguardando leitura de batalha desta semana."}</p>
    <Table {...table} war={entries} fallback={query.isLoading ? "Carregando…" : failed ? "Indisponível" : "Sem leitura"}/>
  </>;
}

export function LadderRankingTable({ week, historical, live, setLive, onlyEligible, setOnlyEligible, ...table }: TableProps & EligibilityFilter & {
  week: string; historical: boolean; live: boolean; setLive: (live: boolean) => void;
}) {
  return <>
    {!historical && <fieldset className="ladder-period"><legend>Classificação</legend>
      <div className="ladder-period-options">
        <button type="button" aria-pressed={!live} onClick={() => setLive(false)}>Último fechamento</button>
        <button type="button" aria-pressed={live} onClick={() => setLive(true)}>Semana em andamento</button>
      </div>
    </fieldset>}
    {live && !historical ? <CurrentRanking {...table} week={week}/> : <ClosedRanking selectedTag={table.selectedTag} week={historical ? week : undefined} onlyEligible={onlyEligible} setOnlyEligible={setOnlyEligible}/>}
  </>;
}
