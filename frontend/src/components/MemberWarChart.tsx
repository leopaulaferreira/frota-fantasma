import { BarChart } from "./BarChart";
import { useState } from "react";
import { Link } from "react-router-dom";
import { date, format, num, type WarStats } from "../lib/api";

export function MemberWarChart({ wars }: { wars: WarStats[] }) {
  const [selectedId, select] = useState<number>();
  const active = wars.find(war => war.warId === selectedId) ?? wars[0];
  if (!active) return null;

  const ordered = [...wars].reverse();
  const points = num(active.points);
  const decks = num(active.decksUsed);
  return (
    <figure className="member-war-chart">
      <figcaption aria-live="polite">
        <div>
          <small>Temporada {active.seasonId} · Publicação de {date(active.publishedAt)}</small>
          <strong>{points === null ? "Pontos sem registro" : format(points) + " pontos"}</strong>
          <span>{decks === null ? "Decks sem registro" : format(decks) + " decks usados"}</span>
        </div>
        <Link to={"/guerras/" + active.warId}>Ver guerra →</Link>
      </figcaption>
      <BarChart title="Pontuação por guerra e temporada" unit="pontos"
        selected={ordered.indexOf(active)} onSelect={i => select(ordered[i].warId)}
        bars={ordered.map(war => ({
          id: war.warId, value: num(war.points), label: date(war.publishedAt).slice(0,5),
          group: "Temp. " + war.seasonId, period: `Temporada ${war.seasonId} · ${date(war.publishedAt)}`,
          detail: num(war.decksUsed) === null ? "Decks sem registro" : format(war.decksUsed.value) + " decks usados",
        }))} />
    </figure>
  );
}
