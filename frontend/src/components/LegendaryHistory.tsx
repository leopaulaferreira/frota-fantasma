import { Link } from "react-router-dom";
import { date } from "../lib/api";
import { LegendaryWinnerSummary, type LegendaryCandidate } from "./LegendaryAward";

export type LegendaryHistoryEntry = {
  week: string;
  finalizedAt: string;
  evaluationId: null;
  title: "FANTASMA_LENDARIO";
  evidence: {
    official: boolean;
    status: string;
    baseline: boolean;
    winner: LegendaryCandidate | null;
  };
};

export function LegendaryHistoryCard({ entry }: { entry: LegendaryHistoryEntry }) {
  const { official, winner, status, baseline } = entry.evidence;
  const outcome = baseline ? "Base registrada para a próxima disputa."
    : status === "MISSED" ? "Semana sem captura válida."
    : status === "INCOMPLETE" ? "Dados insuficientes para confirmar o resultado."
    : "Sem vencedor neste ciclo.";
  return <article>
    <small>Semana de {date(entry.week)} · formalizado em {date(entry.finalizedAt)} · {official ? "Oficial" : "Experimental"}</small>
    <h3>Fantasma Lendário</h3>
    {winner ? <>
      <Link to={"/membros/" + encodeURIComponent(winner.tag)}>{winner.name}</Link>
      <LegendaryWinnerSummary winner={winner} week={entry.week} official={official} allowCopy />
    </> : <p>{outcome}</p>}
    <Link to={"/premiacoes/fantasma-lendario?week=" + entry.week}>Apuração original →</Link>
  </article>;
}
