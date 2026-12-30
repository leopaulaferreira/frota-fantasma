import { Link, useSearchParams } from "react-router-dom";
import { date, format, useApi } from "../lib/api";
import { Heading, QueryState } from "./ui";
import { art, artInteraction } from "./royale";

type Member = {
  tag: string; name: string; complete: number; decks: number; average: number;
  donations: number | null; donationWeeks: number;
};
type Standing = {
  season: number; section: number; wars: number; published: string; status: string; ranking: Member[];
};
type Overview = { currentSeason: number | null; publishedSeasons: number[]; sections: number[]; selected: Standing | null };
export type ImmortalHistoryEntry = {
  week: string; evaluationId: null; title: "ALMA_IMORTAL"; finalizedAt: string; evidence: Standing;
};

const statusLabels: Record<string,string> = {
  AWAITING_COLOSSEUM_RESULT: "Aguardando resultado oficial do Coliseu",
  PARTIAL: "Classificação parcial", READY: "Coliseu encerrado · aguardando publicação",
  MISSING_WARS: "Aguardando resultados oficiais da temporada",
  NO_ELIGIBLE: "Sem candidato elegível no fechamento",
  MISSING_DONATIONS: "Desempate pendente · doações incompletas", FINAL: "Título da temporada",
};
const classification = "/premiacoes/alma-imortal";

function StandingsTable({standing, podium = false}: {standing: Standing; podium?: boolean}) {
  const members = podium ? standing.ranking.slice(0, 3) : standing.ranking;
  if (!members.length) return <p>Nenhum membro classificado neste recorte.</p>;
  return <div className="table-scroll analytics-table">
    <table aria-label={podium ? "Pódio do Alma Imortal" : "Classificação do Alma Imortal"}>
      <thead><tr>{["Posição", "Membro", "Guerras com 16 decks", "Decks usados", "Média de pontos", "Doações observadas"].map(label =>
        <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{members.map((m, i) => <tr key={m.tag}>
        <td>{i+1}º</td><td><Link to={"/membros/" + encodeURIComponent(m.tag)}>{m.name || m.tag}</Link></td>
        <td>{m.complete} / {standing.wars}</td><td>{m.decks}</td><td>{format(m.average)}</td>
        <td>{m.donations === null ? "Sem leitura" : format(m.donations)}
          {m.donationWeeks < standing.wars && <small>{m.donationWeeks}/{standing.wars} semanas com leitura</small>}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function ImmortalHistoryCard({entry}: {entry: ImmortalHistoryEntry}) {
  return <article>
    <small>Temporada {entry.evidence.season} · publicado em {date(entry.finalizedAt)}</small>
    <h3>Alma Imortal</h3>
    <StandingsTable standing={entry.evidence} podium />
    <Link to={classification+"?season="+entry.evidence.season}>Consultar temporada →</Link>
  </article>;
}

export function ImmortalCard() {
  const q = useApi<Overview>("/immortal-season", 60000);
  const s = q.data?.selected;
  const leader = s?.ranking[0];
  return <article className="royale-award award-03" {...artInteraction}>
    <div className="award-stage" aria-hidden="true">
      <div className="art-light"/><span className="award-number">03</span>
      <img className="award-character" src={art("phoenix")} alt="" />
      <img className="award-badge" src={art("star-shine-03")} alt="" />
    </div>
    <div className="award-content">
      <small className="eyebrow">{s ? "Temporada "+s.season : "Premiação por temporada"}</small>
      <h3>Alma Imortal</h3>
      <QueryState query={q}>{s ? <>
        <p>{statusLabels[s.status]}</p>
        {leader && <><Link className="award-winner" to={"/membros/"+encodeURIComponent(leader.tag)}>{leader.name || leader.tag}</Link>
          <p>{format(leader.average)} pontos de média · {leader.donations === null ? "Doações sem leitura" : format(leader.donations)+" doações observadas"}</p></>}
      </> : <p>Aguardando a primeira guerra oficial.</p>}</QueryState>
      <Link className="award-consult" to={classification} aria-label="Consultar classificação do Alma Imortal">Consultar</Link>
    </div>
  </article>;
}

export function ImmortalClassification() {
  const [params, setParams] = useSearchParams();
  const season = params.get("season") || "";
  const section = params.get("section") || "";
  const query = new URLSearchParams();
  if (season) query.set("season", season);
  if (section) query.set("section", section);
  const q = useApi<Overview>("/immortal-season" + (query.size ? "?" + query : ""), 60000);
  const archived = Boolean(season && Number(season) !== q.data?.currentSeason);
  const s = q.data?.selected;
  return <>
    <Heading title="Alma Imortal" eyebrow="CLASSIFICAÇÃO DA TEMPORADA" />
    <Link to="/premiacoes">Voltar às premiações</Link>
    <QueryState query={q}>
      {q.data && <section className="panel">
        <div className="toolbar">
          <label>Temporada
            <select value={archived ? season : ""} onChange={e => setParams(e.target.value ? {season: e.target.value} : {})}>
              <option value="">{q.data.currentSeason ? "Temporada "+q.data.currentSeason+" · Atual" : "Temporada atual"}</option>
              {archived && !q.data.publishedSeasons.includes(Number(season)) && <option value={season}>Temporada {season} · Sem publicação</option>}
              {q.data.publishedSeasons.filter(n => n !== q.data?.currentSeason).map(n =>
                <option key={n} value={n}>Temporada {n}</option>)}
            </select>
          </label>
          {!archived && <label>Classificação até a semana
            <select value={section} onChange={e => setParams(e.target.value ? {section: e.target.value} : {})}>
              <option value="">Última encerrada</option>
              {q.data.sections.map(n => <option key={n} value={n}>Semana {n+1}</option>)}
            </select>
          </label>}
        </div>
        {!archived && !q.data.publishedSeasons.some(n => n !== q.data?.currentSeason) && <p className="muted">Ainda não há pódios publicados de temporadas anteriores.</p>}
        {s ? <>
          <strong>{statusLabels[s.status]}</strong>
          <p>{s.wars} {s.wars===1 ? "guerra encerrada" : "guerras encerradas"} até {date(s.published)}.</p>
          <p>Ordem por guerras com 16 decks, total de decks e média de pontos. Em empate, vence a maior soma dos picos semanais de doações observadas. A tag decide a igualdade total.</p>
          {s.status==="FINAL" && <><h3>Pódio da temporada</h3><StandingsTable standing={s} podium /></>}
          {s.status==="FINAL" ? <details><summary>Classificação completa</summary><StandingsTable standing={s} /></details> : <StandingsTable standing={s}/>}
        </> : <p>{archived ? "Esta temporada não tem pódio publicado." : "Aguardando resultado oficial da guerra."}</p>}
      </section>}
    </QueryState>
  </>;
}
