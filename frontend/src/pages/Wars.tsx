import { BarChart } from "../components/BarChart";
import { WarEvidence } from "../components/WarEvidence";
import { Fragment, useState, useRef, useId } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQuery, useQueries } from "@tanstack/react-query";
import {
  api,
  useApi,
  format,
  date,
  num,
  type Report,
  type Page,
} from "../lib/api";
import { Heading, QueryState, MetricView } from "../components/ui";
import {
  warLabel,
  known,
  totals,
  percent,
  recurrence,
  range,
  type WarSummary,
  type WarDetail,
  type WarPlayer,
  type WarEvent,
} from "../lib/warAnalysis";
async function events() {
  const result: WarEvent[] = [];
  for (let page = 0; ; page++) {
    const r = await api<Page<WarEvent>>(`/clan/events?page=${page}&size=100`);
    result.push(...r.items);
    if (result.length >= r.totalElements || !r.items.length) return result;
  }
}
export function Wars() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [url, setUrl] = useSearchParams();
  const [open, setOpen] = useState<string | null>(null);
  const setRange = (metric: "points" | "decks", bound: string, other: string, value: string) =>
    setUrl(previous => {
      const next = new URLSearchParams(previous);
      if (metric === "decks" && !deckPreset && next.get(metric)?.includes(":")) {
        const [min, max] = next.get(metric)!.split(":");
        next.set("deckMin", min);
        next.set("deckMax", max);
      }
      value ? next.set(bound, value) : next.delete(bound);
      if (value || next.get(other)) next.set(metric, "range");
      else next.delete(metric);
      return next;
    });
  const set = (key: string, value: string) =>
    setUrl((p) => {
      const q = new URLSearchParams(p);
      if (key === "points") { q.delete("min"); q.delete("max"); }
      if (key === "decks") { q.delete("deckMin"); q.delete("deckMax"); }
      value ? q.set(key, value) : q.delete(key);
      return q;
    });
  const v = (key: string) => url.get(key) || "";
  const count = [2, 4, 6, 10].includes(Number(v("period")))
    ? Number(v("period"))
    : 4;
  const list = useQuery({
    queryKey: ["war-analysis-archive"],
    queryFn: async () => {
      const items: WarSummary[] = [];
      for (let page = 0; ; page++) {
        const r = await api<Page<WarSummary>>(`/wars?page=${page}&size=100`);
        items.push(...r.items);
        if (items.length >= r.totalElements || !r.items.length) break;
      }
      const unique = new Map<string, WarSummary>();
      for (const w of items) {
        const key = w.seasonId + ":" + w.sectionIndex;
        const existing = unique.get(key);
        if (
          !existing ||
          (w.source === "DIRECT_API" && existing.source !== "DIRECT_API")
        )
          unique.set(key, w);
      }
      return {
        items: [...unique.values()].sort((a, b) =>
          b.publishedAt.localeCompare(a.publishedAt),
        ),
        totalElements: unique.size,
      };
    },
  });
  const roster = useApi<{ tag: string; name: string }[]>("/clan/members");
  const analytics = useApi<Report>("/analytics");
  const zone = String(
    analytics.data?.recommendationRules?.settings.analytics.timezone ||
      "America/Sao_Paulo",
  );
  const membership = useQuery({
    queryKey: ["war-analysis-events"],
    queryFn: events,
  });
  const current = useApi<{
    snapshot: { capturedAt: string; periodType: string };
    race: {
      clan?: {
        fame?: number;
        clanScore?: number;
        participants?: {
          tag: string;
          name: string;
          fame: number | null;
          decksUsed: number | null;
        }[];
      };
    };
  }>("/wars/current");
  const selected = useQuery({
    queryKey: ["war-detail", id],
    queryFn: () => api<WarDetail>("/wars/" + id),
    enabled: !!id,
  });
  const summaries = (list.data?.items || [])
    .filter(
      (w) =>
        !id || (selected.data && w.publishedAt <= selected.data.war.publishedAt),
    )
    .slice(0, Math.max(4, count));
  const history = useQueries({
    queries: summaries.map((w) => ({
      queryKey: ["war-detail", String(w.id)],
      queryFn: () => api<WarDetail>("/wars/" + w.id),
    })),
  });
  // Keep the chronological positions intact if a detail is missing.
  const official: WarDetail[] = [];
  for (const query of history.slice(0, 4)) {
    if (!query.data) break;
    official.push(query.data);
  }
  const graphWars = history.slice(0, count).flatMap(q => q.data ? [q.data] : []);
  const historyReady = official.length > 0 && official.length === Math.min(history.length, 4);
  const comparison = useQuery({
    queryKey: ["war-detail", v("compare")],
    queryFn: () => api<WarDetail>("/wars/" + v("compare")),
    enabled: /^\d+$/.test(v("compare")),
  });
  const partial = !id;
  const base: WarPlayer[] = id
    ? selected.data?.participants || []
    : (current.data?.race.clan?.participants || []).map((p) => ({
        playerTag: p.tag,
        name: p.name,
        contribution: p.fame,
        decksUsed: p.decksUsed,
      }));
  const tags = roster.data ? new Set(roster.data.map((m) => m.tag)) : null;
  const prior = partial ? official[0] : official.find((w) => w.war.id !== Number(id));
  const anchor = partial
    ? analytics.data?.generatedAt || new Date().toISOString()
    : selected.data?.war.publishedAt || "";
  const universe =
    v("membership") === "roster" && roster.data
      ? [
          ...base,
          ...roster.data
            .filter((m) => !base.some((p) => p.playerTag === m.tag))
            .map((m) => ({
              playerTag: m.tag,
              name: m.name,
              contribution: null,
              decksUsed: null,
            })),
        ]
      : base;
  const data = universe.map((p) => {
    const player = analytics.data?.players.find((x) => x.tag === p.playerTag);
    const donor = player?.donations.find(
      (d) => d.week === analytics.data?.week,
    )?.observedDonations;
    const previous =
      prior?.participants.find((x) => x.playerTag === p.playerTag)
        ?.contribution ?? null;
    const samples = official
      .slice(0, 4)
      .map((w) =>
        known(
          w.participants.find((x) => x.playerTag === p.playerTag)?.contribution,
        ),
      )
      .filter((x): x is number => x !== null);
    const rec = recurrence(
      p.playerTag,
      official,
      membership.data || [],
      anchor,
    );
    return {
      ...p,
      previous,
      variation:
        p.contribution !== null && previous !== null
          ? p.contribution - previous
          : null,
      averageSample: samples.length,
      average: samples.length
        ? samples.reduce((a, b) => a + b, 0) / samples.length
        : null,
      donation: num(donor),
      donor,
      rec,
      situation:
        p.contribution === null
          ? "Dados insuficientes"
          : rec.twoBelow || rec.twoZero || rec.threeFour
            ? "Reincidência confirmada"
            : p.contribution < 1600
              ? partial
                ? "Parcial abaixo da meta"
                : "Abaixo da meta"
              : "Meta atingida",
    };
  });
  const rows = data
    .filter((p) => {
      if (
        !`${p.name} ${p.playerTag}`
          .toLocaleLowerCase()
          .includes(v("search").toLocaleLowerCase())
      )
        return false;
      if (
        ["current", "former", "roster"].includes(v("membership")) &&
        (!tags ||
          (v("membership") === "former"
            ? tags.has(p.playerTag)
            : !tags.has(p.playerTag)))
      )
        return false;
      const points = known(p.contribution),
        decks = known(p.decksUsed);
      if (
        (v("points") === "zero" && points !== 0) ||
        (v("points") === "low" && (points === null || points >= 1600)) ||
        (v("points") === "target" && (points === null || points < 1600)) ||
        (v("points") === "range" && !range(points, v("min"), v("max")))
      )
        return false;
      if (v("decks")) {
        const [a, b] = v("decks") === "range" ? [v("deckMin"), v("deckMax")] : v("decks").split(":");
        if (!range(decks, a, b)) return false;
      }
      if (
        v("recurrence") &&
        (!membership.isSuccess ||
          !p.rec[v("recurrence") as keyof typeof p.rec])
      )
        return false;
      if (
        v("donations") === "zero" &&
        !(
          p.donation === 0 &&
          p.donor?.quality === "AVAILABLE" &&
          !p.donor.incompletePeriod
        )
      )
        return false;
      if (
        v("donations") === "low" &&
        (p.donation === null || p.donation >= 50 || p.donor?.incompletePeriod)
      )
        return false;
      if (
        v("donations") === "range" &&
        (!range(p.donation, v("dmin"), v("dmax")) || p.donor?.incompletePeriod)
      )
        return false;
      return true;
    })
    .sort((a, b) => {
      const key = v("sort") || "contribution";
      const x = a[key as keyof typeof a],
        y = b[key as keyof typeof b];
      if (x == null || y == null)
        return x == y
          ? a.playerTag.localeCompare(b.playerTag)
          : x == null
            ? 1
            : -1;
      return (
        (typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y))) *
          (v("direction") === "asc" ? 1 : -1) ||
        a.playerTag.localeCompare(b.playerTag)
      );
    });
  const columns = [
    ["contribution", "Pontos"],
    ["decksUsed", "Decks"],
    ["previous", "Guerra anterior"],
    ["variation", "Variação"],
    ["average", "Média de 4"],
    ["donation", "Doações"],
    ["situation", "Situação"],
  ] as const;
  const hidden = v("hide").split(",");
  const deckPreset = ["", "0:0", "1:15", "16:16"].includes(v("decks"));
  const hasAdvancedFilters = v("points") === "range" || !deckPreset || !!v("donations");
  const select = (key: string, label: string, options: string[][]) => (
    <label>
      {label}
      <select
        aria-label={label}
        value={key === "period" && count === 4 || key === "membership" && v(key) === "present" ? "" : v(key)}
        onChange={(e) => set(key, e.target.value)}
      >
        <option value="">
          {key === "period" ? "Últimas 4 (padrão)" : key === "membership" ? "Participantes da guerra" : "Todos"}
        </option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const input = (key: string, label: string, type = "number") => (
    <label>
      {label}
      <input
        type={type}
        value={v(key)}
        onChange={(e) => set(key, e.target.value)}
      />
    </label>
  );
  const a = totals(base),
    b = comparison.data
      ? totals(comparison.data.participants)
      : prior
        ? totals(prior.participants)
        : null;
  return (
    <>
      <Heading title="Guerras do clã" eyebrow="RESULTADOS E PARTICIPAÇÃO" />
      <p className="lede">Acompanhe a corrida atual, consulte resultados encerrados e compare a participação dos membros.</p>
      <div className="toolbar">
        <label>
          Guerra selecionada
          <select
            value={id || ""}
            onChange={(e) => {
              navigate(
                "/guerras" +
                  (e.target.value ? "/" + e.target.value : "") +
                  "?" +
                  url.toString(),
              );
            }}
          >
            <option value="">Corrida atual · parcial</option>
            {list.data?.items.map((w) => (
              <option key={w.id} value={w.id}>
                {warLabel(w, zone)}
                {w.source === "ROYALEAPI_IMPORT" ? " · Importação" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Comparar com
          <select
            value={v("compare")}
            onChange={(e) => set("compare", e.target.value)}
          >
            <option value="">Guerra anterior</option>
            {list.data?.items.map((w) => (
              <option key={w.id} value={w.id}>
                {warLabel(w, zone)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <QueryState query={id ? selected : current}>
        <p className="callout">
          {partial
            ? "Captura parcial da corrida"
            : selected.data?.war.source === "ROYALEAPI_IMPORT"
              ? "Registro importado"
              : "Resultado oficial"}{" "}
          · Tipo: {partial ? current.data?.snapshot.periodType : "histórico"} ·
          Captura:{" "}
          {date(
            id
              ? selected.data?.war.capturedAt
              : current.data?.snapshot.capturedAt,
          )}
          .{" "}
          {id && (
            <>
              Publicação: {date(selected.data?.war.publishedAt)} · Período
              efetivo: {date(selected.data?.war.startDate)} →{" "}
              {date(selected.data?.war.endDate)}.
            </>
          )}{" "}
          Pontos ausentes não significam zero; 16 decks é uma referência, não
          disponibilidade comprovada.
        </p>
        <h2>Resumo da guerra</h2>
        <section
          className="war-summary"
          aria-label="Indicadores da guerra selecionada"
        >
          {[
            {
              name: "Soma observada de contribuições",
              value: a.sum,
              explanation:
                "Soma dos pontos individuais conhecidos. Não representa o score oficial do clã. Registros ausentes não são convertidos em zero.",
            },
            {
              name: "Meta atingida",
              value: a.target,
              explanation:
                "Participantes com pontuação registrada igual ou superior a 1.600. O indicador descreve a guerra selecionada, antes dos filtros da tabela.",
            },
            {
              name: "Zero ataques explícito",
              value: a.zero,
              explanation:
                "Participantes cujo registro informa exatamente zero decks utilizados. Ausência de registro não confirma zero ataques. Em uma captura parcial, o jogador ainda pode atacar.",
            },
            {
              name: "Decks observados",
              value: a.decks,
              explanation:
                "Soma dos decks utilizados informados nos registros disponíveis. Não comprova que todos os jogadores tiveram 16 decks à disposição.",
            },
            {
              name: "Variação da soma (%)",
              value: a.complete && b?.complete ? percent(a.sum, b.sum) : null,
              explanation:
                "Diferença entre a soma selecionada e a soma de comparação, dividida pela soma de comparação, em porcentagem. Só é calculada quando todos os participantes registrados têm pontos nas duas bases e a soma de comparação é diferente de zero. Os elencos podem ser diferentes.",
            },
          ].map((metric) => (
            <WarSummaryMetric
              key={metric.name}
              {...metric}
              context={`${partial ? "Captura parcial da corrida" : selected.data?.war.source === "ROYALEAPI_IMPORT" ? "Registro importado" : "Resultado oficial"}. Amostra: ${a.sample}/${a.total} participantes com pontos; ${a.deckSample}/${a.total} com decks. Universo: participantes registrados na guerra, antes dos filtros.`}
              comparison={
                metric.name === "Variação da soma (%)"
                  ? `Base selecionada: ${format(a.sum)} pontos. Comparação: ${comparison.data || prior ? warLabel((comparison.data || prior)!.war, zone) : "Sem guerra disponível"}; ${format(b?.sum)} pontos; ${b?.sample ?? 0}/${b?.total ?? 0} participantes com pontos.`
                  : undefined
              }
            />
          ))}
        </section>
        <p className="muted">
          Amostra: {a.sample}/{a.total} participantes com pontos; {a.deckSample}
          /{a.total} com decks. Soma individual não é score oficial do clã.
          Variação usa populações que podem ser diferentes.
        </p>
        <details open={!!v("compare")}>
          <summary>Comparação lado a lado</summary>
          <div className="table-scroll analytics-table">
            <table>
              <thead>
                <tr>
                  <th>Indicador</th>
                  <th>Selecionada {partial ? "(parcial)" : ""}</th>
                  <th>
                    Comparação{" "}
                    {comparison.data?.war.source === "ROYALEAPI_IMPORT"
                      ? "(importação)"
                      : "(histórico)"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  [
                    "Medalhas do clã (campo fame)",
                    id
                      ? selected.data?.war.fame
                      : current.data?.race.clan?.fame,
                    (comparison.data || prior)?.war.fame,
                  ],
                  [
                    "Score do clã (campo clanScore)",
                    id
                      ? selected.data?.war.clanScore
                      : current.data?.race.clan?.clanScore,
                    (comparison.data || prior)?.war.clanScore,
                  ],
                  ["Soma individual observada", a.sum, b?.sum],
                  ["Média por jogador com pontos", a.average, b?.average],
                  ["Zero ataques explícito", a.zero, b?.zero],
                  ["Meta atingida", a.target, b?.target],
                  ["Decks observados", a.decks, b?.decks],
                ].map(([label, x, y]) => (
                  <tr key={String(label)}>
                    <th>{label}</th>
                    <td>{format(x)}</td>
                    <td>{format(y)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Melhoraram:{" "}
            {base
              .filter((p) => {
                const old = (comparison.data || prior)?.participants.find(
                  (x) => x.playerTag === p.playerTag,
                );
                return (
                  p.contribution !== null &&
                  old?.contribution != null &&
                  p.contribution > old.contribution
                );
              })
              .map((p) => p.name + " (" + p.playerTag + ")")
              .join(", ") || "Nenhum confirmado"}
          </p>
          <p>
            Pioraram:{" "}
            {base
              .filter((p) => {
                const old = (comparison.data || prior)?.participants.find(
                  (x) => x.playerTag === p.playerTag,
                );
                return (
                  p.contribution !== null &&
                  old?.contribution != null &&
                  p.contribution < old.contribution
                );
              })
              .map((p) => p.name + " (" + p.playerTag + ")")
              .join(", ") || "Nenhum confirmado"}
          </p>
        </details>
        <div className="toolbar">
          {input("search", "Nome ou player_tag", "search")}
          {select("membership", "Vínculo", [
            ["current", "Membros atuais participantes"],
            ["former", "Ex-membros participantes"],
            ["roster", "Elenco atual, inclusive sem registro"],
          ])}
          {select("points", "Pontuação", [
            ["zero", "Zero"],
            ["low", "Abaixo de 1.600"],
            ["target", "Meta atingida"],
            ...(v("points") === "range" ? [["range", "Intervalo personalizado"]] : []),
          ])}
          {select("decks", "Decks usados", [
            ["0:0", "0"], ["1:15", "1–15"], ["16:16", "16"],
            ...(!deckPreset ? [[v("decks"), v("decks") === "range" ? "Intervalo personalizado" : v("decks").replace(":", "–")]] : []),
          ])}
          {select("recurrence", "Reincidência", [
            ["twoZeroPoints", "Duas guerras zeradas"],
            ["twoZero", "Duas guerras sem ataques"],
            ["twoBelow", "Duas consecutivas abaixo da meta"],
            ["threeFour", "Três das últimas quatro abaixo"],
          ])}
          <button onClick={() => setUrl({})}>Limpar filtros</button>
        </div>
        <details open={hasAdvancedFilters}>
          <summary>Mais filtros</summary>
          <div className="toolbar">
            {(["points", "decks"] as const).map(metric => {
              const isPoints = metric === "points";
              const [min, max] = isPoints ? ["min", "max"] : ["deckMin", "deckMax"];
              const legacyDecks = !isPoints && !deckPreset && v(metric) !== "range" ? v(metric).split(":") : [];
              return <fieldset key={metric}>
                <legend>{isPoints ? "Intervalo de pontos" : "Intervalo de decks"}</legend>
                {([min, max] as const).map((bound, index) =>
                  <label key={bound}>{isPoints ? "Pontos" : "Decks"} {index ? "máximos" : "mínimos"}
                    <input type="number" min="0" max={isPoints ? undefined : 16}
                      value={v(metric) === "range" ? v(bound) : legacyDecks[index] || ""}
                      onChange={e => setRange(metric, bound, index ? min : max, e.target.value)} />
                  </label>)}
              </fieldset>;
            })}
          {select("donations", "Doações", [
            ["zero", "Zero confirmado"],
            ["low", "Abaixo de 50 com cobertura"],
            ["range", "Intervalo com cobertura"],
          ])}
          {v("donations") === "range" && (
            <>
              {input("dmin", "Doações mínimas")}
              {input("dmax", "Doações máximas")}
            </>
          )}
          </div>
          <p className="muted">Doações da semana de {date(analytics.data?.week)}. As faixas exigem cobertura completa.</p>
        </details>
        <p className="muted">
          Reincidência exige vínculo anterior à guerra; sem datas oficiais, usa
          margem conservadora de sete dias antes da publicação. Nomes iguais são
          separados pela tag.
        </p>
        {(!historyReady ||
          membership.isError ||
          analytics.isError ||
          roster.isError ||
          list.isError ||
          comparison.isError) && (
          <p role="status">
            Histórico, vínculo ou doações incompletos. Filtros dependentes podem
            não ter evidência suficiente.{" "}
            {history.some((q) => q.isError)
              ? "Falha ao carregar histórico."
              : ""}
          </p>
        )}
        <details>
          <summary>Colunas visíveis</summary>
          <div className="toolbar">
            {columns.map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(key)}
                  onChange={(e) =>
                    set(
                      "hide",
                      e.target.checked
                        ? hidden.filter((k) => k !== key).join(",")
                        : [...hidden, key].filter(Boolean).join(","),
                    )
                  }
                />
                {label}
              </label>
            ))}
          </div>
        </details>
        <p role="status">
          {rows.length} resultados · {universe.length} registros
        </p>
        <div className="table-scroll analytics-table war-player-table">
          <table>
            <thead>
              <tr>
                {[
                  ["name", "Jogador"],
                  ...columns.filter(([key]) => !hidden.includes(key)),
                ].map(([key, label]) => (
                  <th
                    key={key}
                    aria-sort={
                      v("sort") === key
                        ? v("direction") === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      onClick={() => {
                        const q = new URLSearchParams(url);
                        q.set("sort", key);
                        q.set(
                          "direction",
                          v("sort") === key && v("direction") === "asc"
                            ? "desc"
                            : "asc",
                        );
                        setUrl(q);
                      }}
                    >
                      {label} ↕
                    </button>
                  </th>
                ))}
                <th>Evidências</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <Fragment key={p.playerTag}>
                  <tr className="war-member-row">
                    <td>
                      <Link
                        className="analytics-name"
                        to={"/membros/" + encodeURIComponent(p.playerTag)}
                      >
                        {p.name}
                      </Link>
                      <small>
                        {p.playerTag}
                        {tags && !tags.has(p.playerTag) ? " · Ex-membro" : ""}
                      </small>
                    </td>
                    {columns
                      .filter(([key]) => !hidden.includes(key))
                      .map(([key]) => (
                        <td key={key}>
                          <span
                            className={
                              typeof p[key] === "number"
                                ? "analytics-number"
                                : "analytics-text"
                            }
                          >
                            {format(p[key])}
                          </span>
                          {key === "average" && (
                            <small>
                              {p.averageSample}/4 guerras com pontos
                            </small>
                          )}
                          {key === "donation" && p.donor?.incompletePeriod && (
                            <small>Limite inferior · incompleto</small>
                          )}
                        </td>
                      ))}
                    <td>
                      {selected.data && (
                        <WarEvidence
                          war={selected.data.war}
                          participant={{
                            decksUsedToday: null,
                            boatAttacks: null,
                            repairPoints: null,
                            battlesPlayed: null,
                            wins: null,
                            losses: null,
                            ...p,
                          }}
                        />
                      )}
                      <button
                        aria-expanded={open === p.playerTag}
                        onClick={() =>
                          setOpen(open === p.playerTag ? null : p.playerTag)
                        }
                      >
                        Evolução e contexto
                      </button>
                      <Link
                        to={"/comparar?tags=" + encodeURIComponent(p.playerTag)}
                      >
                        Comparar jogador
                      </Link>
                    </td>
                  </tr>
                  {open === p.playerTag && (
                    <tr>
                      <td
                        colSpan={
                          columns.filter(([key]) => !hidden.includes(key))
                            .length + 2
                        }
                      >
                        <h3>{p.name} · evolução</h3>
                        <Evolution
                          tag={p.playerTag}
                          wars={official.slice(0, 4)}
                        />
                        {p.donor && (
                          <MetricView
                            name="Doações observadas"
                            metric={p.donor}
                          />
                        )}
                        <p>
                          {p.situation}. Reincidência não utiliza capturas
                          parciais ou importações. Ausência de evento não
                          comprova permanência anterior.
                        </p>
                        <details>
                          <summary>Registro da guerra selecionada</summary>
                          <pre>
                            {JSON.stringify(
                              {
                                fonte: partial
                                  ? "CAPTURA_PARCIAL"
                                  : selected.data?.war.source || "DIRECT_API",
                                pontos: p.contribution,
                                decks: p.decksUsed,
                              },
                              null,
                              2,
                            )}
                          </pre>
                        </details>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <details>
          <summary>Histórico visual do clã · {count} guerras</summary>
          {select("period", "Período do gráfico", [
            ["2", "Últimas 2"], ["6", "Últimas 6"], ["10", "Últimas 10"],
          ])}
          <section className="evolution-card">
            <h3>Pontos observados do clã</h3>
            <BarChart title="Pontos do clã por guerra" unit="pontos" bars={[...graphWars].reverse().map(w => {
              const t = totals(w.participants);
              return {id: w.war.id, value: t.sum, label: date(w.war.publishedAt).slice(0,5),
                period: warLabel(w.war,zone), partial: !t.complete,
                detail: `${t.sample}/${t.total} registros · ${w.war.source || "DIRECT_API"}`};
            })} />
            {graphWars.map(w => <Link className="war-chart-link" key={w.war.id} to={"/guerras/" + w.war.id + "?" + url.toString()}>{warLabel(w.war, zone)} →</Link>)}
          </section>
        </details>
      </QueryState>
    </>
  );
}
function Evolution({ tag, wars }: { tag: string; wars: WarDetail[] }) {
  const data = [...wars].reverse().map((w) => ({
    war: w.war,
    p: w.participants.find((p) => p.playerTag === tag),
  }));
  return (
    <>
      {(["contribution","decksUsed"] as const).map(key => {
        const points = key === "contribution";
        const title = (points ? "Pontos" : "Decks usados") + " nas últimas quatro guerras";
        return <section className="evolution-card" key={key}>
          <h3>{title}</h3>
          <p className="muted">{points ? "Linha de meta · 1.600 pontos" : "Referência de 16 decks por guerra"}</p>
          <BarChart title={title} unit={points ? "pontos" : "decks"} maximum={points ? 3200 : 16} target={points ? 1600 : 16}
            bars={data.map(({war,p}) => ({
              id: war.id, value: p?.[key] ?? null, label: date(war.publishedAt).slice(0,5),
              period: `Temporada ${war.seasonId} · ${date(war.publishedAt)}`,
              detail: points ? (p?.decksUsed == null ? "Decks sem registro" : p.decksUsed + " decks usados")
                : (p?.contribution == null ? "Pontos sem registro" : format(p.contribution) + " pontos"),
            }))} />
        </section>;
      })}
      <p>
        {data.length >= 2 &&
        data.at(-1)?.p?.contribution != null &&
        data.at(-2)?.p?.contribution != null
          ? data.at(-1)!.p!.contribution! > data.at(-2)!.p!.contribution!
            ? "Pontuação em alta frente à guerra anterior."
            : data.at(-1)!.p!.contribution! < data.at(-2)!.p!.contribution!
              ? "Queda de pontuação frente à guerra anterior."
              : "Pontuação estável."
          : "Tendência: dados insuficientes."}
      </p>
      <div className="table-scroll analytics-table">
        <table>
          <thead>
            <tr>
              <th>Guerra/publicação</th>
              <th>Pontos</th>
              <th>Decks</th>
              <th>Leitura</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={d.war.id}>
                <td>
                  {i + 1}. {date(d.war.publishedAt)} ·{" "}
                  {d.war.source || "DIRECT_API"}
                </td>
                <td>{format(d.p?.contribution)}</td>
                <td>{format(d.p?.decksUsed)}</td>
                <td>
                  {d.p?.decksUsed === 0
                    ? "Zero ataques explícito"
                    : d.p?.contribution == null
                      ? "Dados insuficientes"
                      : d.p.contribution >= 1600
                        ? "Meta atingida"
                        : "Abaixo da meta"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function WarSummaryMetric({
  name,
  value,
  explanation,
  context,
  comparison,
}: {
  name: string;
  value: number | null;
  explanation: string;
  context: string;
  comparison?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        className="war-summary-card"
        aria-haspopup="dialog"
        aria-label={`Ver detalhes: ${name}`}
        onClick={() => dialog.current?.showModal()}
      >
        <span>{name}</span>
        <strong className={value === null ? "unavailable" : ""}>
          {format(value)}
        </strong>
        <small>Ver detalhes →</small>
      </button>
      <dialog ref={dialog} className="metric-dialog" aria-labelledby={titleId}>
        <header className="metric-dialog-header">
          <h2 id={titleId}>{name}</h2>
          <button
            type="button"
            autoFocus
            aria-label="Fechar explicação"
            onClick={() => dialog.current?.close()}
          >
            Fechar
          </button>
        </header>
        <div className="metric-dialog-body">
          <div className="metric-result">
            <strong>{format(value)}</strong>
          </div>
          <p>{explanation}</p>
          <p>{context}</p>
          {comparison && <p>{comparison}</p>}
        </div>
      </dialog>
    </>
  );
}
