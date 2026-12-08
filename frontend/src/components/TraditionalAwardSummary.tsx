import { useState } from "react";
import { date, format, type Highlight } from "../lib/api";
import { title } from "../lib/labels";

export function TraditionalAwardSummary({ highlight, week, name, final, decks, allowCopy = false }: {
  highlight: Highlight;
  week: string;
  name: string;
  final: boolean;
  decks?: unknown;
  allowCopy?: boolean;
}) {
  const [feedback, setFeedback] = useState("");
  const { result } = highlight;
  if (!highlight.playerTag || typeof result.value !== "number") return null;
  const value = format(result.value);
  let detail: string;
  switch (highlight.title) {
    case "CAPITAO_DA_GUERRA":
      detail = `${value} pontos na guerra` + (decks != null ? ` e ${decks} decks utilizados` : "");
      break;
    case "GUARDIAO_DA_FROTA": {
      detail = result.period.basis.startsWith("WEEKLY_PEAK_COUNTER")
        ? `um pico observado de ${value} doações no ciclo encerrado`
        : `${value} doações observadas no período`;
      if (result.period.from && result.period.to) {
        const day = new Intl.DateTimeFormat("pt-BR", {timeZone: "America/Sao_Paulo"});
        detail += ` (de ${day.format(new Date(result.period.from))} a ${day.format(new Date(Date.parse(result.period.to) - 1))})`;
      }
      break;
    }
    case "ALMA_IMORTAL":
      detail = `média de ${value} pontos em ${result.warsConsidered} ${result.warsConsidered === 1 ? "guerra considerada" : "guerras consideradas"}`;
      break;
    default:
      return null;
  }
  const text = `${title(highlight.title)} · Semana de ${date(week)}. ${name} ${final ? "venceu" : "lidera a projeção"} com ${detail}.`;
  return <div className="legendary-verdict">
    <p>{text}</p>
    {allowCopy && <>
    <button type="button" onClick={async () => {
      try {
        await navigator.clipboard.writeText(text);
        setFeedback("Resumo copiado.");
      } catch {
        setFeedback("Selecione o resumo acima para copiar.");
      }
    }}>Copiar resumo</button>
    <small role="status">{feedback}</small>
    </>}
  </div>;
}
