import { Check } from "lucide-react";
import type { LegendaryOverview } from "../components/LegendaryAward";
import { ApiError, date, useApi } from "../lib/api";
import { mondayOf, shiftWeek } from "../lib/weeks";

export type Climber = { tag: string; name: string; firstTrophies: number; lastTrophies: number; peakTrophies?: number | null };
export type IncompleteClimb = Omit<Climber, "firstTrophies" | "lastTrophies"> & { firstTrophies: number | null; lastTrophies: number | null };
type TableProps = { rows: Climber[]; unranked: IncompleteClimb[]; selectedTag: string; onSelect: (tag: string) => void; closing: boolean };
type WarCell = { medals?: number | null; decks?: number | null; status: string; detail?: string; highlight?: "eligible" | "goal" | "missed" };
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
          {entry?.highlight === "eligible" && <Check size={14} aria-hidden="true" />}
          {entry?.status ?? fallback}</span>
          {entry?.detail && <small>{entry.detail}</small>}</td>
      </tr>;
    })}</tbody>
  </table></div>;
}

function ClosedRanking({ week, ...table }: TableProps & { week: string }) {
  const query = useApi<LegendaryOverview>("/legendary-awards?week=" + week, 60000);
  const result = query.data?.result;
  const complete = result?.cycle.status === "COMPLETE";
  const entries = new Map<string, WarCell>();
  for (const c of result?.candidates ?? []) {
    const met = c.warMedals != null && c.warMedals >= 1600 && c.decksUsed === 16;
    const winner = complete && c.tag === result?.cycle.winnerTag;
    const status = complete && c.eligible ? (winner ? "Vencedor" : "Elegível")
      : !complete ? (result?.cycle.finalizedAt ? "Sem resultado" : "Apuração pendente")
      : met ? "Meta atingida · fora da disputa"
      : c.warMedals == null || c.decksUsed == null ? "Sem confirmação" : "Meta não atingida";
    const missed = complete && c.warMedals != null && c.decksUsed != null && !met;
    entries.set(c.tag, { medals: c.warMedals, decks: c.decksUsed, status,
      highlight: complete && c.eligible ? "eligible" : missed ? "missed" : undefined,
      detail: complete && !c.eligible && (met || c.warMedals == null || c.decksUsed == null) ? c.reasons.join(" · ") : undefined });
  }
  const fallback = query.isLoading ? "Carregando…" : complete ? "Fora do elenco do fechamento" : "Sem apuração";
  const unavailable = query.isError && !(query.error instanceof ApiError && query.error.status === 404);
  return <>
    <p className="muted">Fechamento de {date(week)} · {unavailable ? "Falha ao consultar a apuração."
      : !result && !query.isLoading ? "Sem apuração disponível."
      : result && !complete ? result.notice : "Meta de guerra de 1.600 medalhas e exatamente 16 decks."}</p>
    <Table {...table} war={entries} fallback={unavailable ? "Indisponível" : fallback}/>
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

export function LadderRankingTable({ week, historical, live, setLive, ...table }: TableProps & {
  week: string; historical: boolean; live: boolean; setLive: (live: boolean) => void;
}) {
  return <>
    {!historical && <fieldset className="ladder-period"><legend>Guerra de referência</legend>
      <div className="ladder-period-options">
        <button type="button" aria-pressed={!live} onClick={() => setLive(false)}>Último fechamento</button>
        <button type="button" aria-pressed={live} onClick={() => setLive(true)}>Semana em andamento</button>
      </div>
    </fieldset>}
    {live && !historical ? <CurrentRanking {...table} week={week}/> : <ClosedRanking {...table} week={week}/>}
  </>;
}
