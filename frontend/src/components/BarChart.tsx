import { useId, useRef, useState } from "react";
import { format } from "../lib/api";
import "./barChart.css";

export type ChartBar = {
  id: string | number;
  value: number | null;
  label: string;
  period: string;
  group?: string;
  detail?: string;
  partial?: boolean;
  note?: string;
};

type Props = {
  title: string;
  bars: ChartBar[];
  unit: string;
  maximum?: number;
  target?: number;
  selected?: number;
  onSelect?: (index: number) => void;
  onActivate?: (index: number) => void;
};

export function BarChart({ title, bars, unit, maximum, target, selected, onSelect, onActivate }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const tipId = useId();
  const [tip, setTip] = useState<{id: ChartBar["id"]; left: number; top: number} | null>(null);
  const active = tip && bars.find(bar => bar.id === tip.id);
  const scale = Math.max(1, maximum ?? 0, target ?? 0, ...bars.map(bar => bar.value ?? 0));
  const valueText = (bar: ChartBar) => bar.value === null ? "Sem dados" : format(bar.value) + (unit === "%" ? "%" : " " + unit);
  const groups: {name: string; count: number}[] = [];
  for (const bar of bars) {
    if (!bar.group) continue;
    const previous = groups.at(-1);
    if (previous?.name === bar.group) previous.count++;
    else groups.push({name: bar.group, count: 1});
  }

  function inspect(index: number, button: HTMLButtonElement, x?: number) {
    const frame = container.current!.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    const offset = (x ?? rect.left + rect.width / 2) - frame.left;
    const width = Math.min(208, frame.width);
    setTip({
      id: bars[index].id,
      left: Math.max(0, Math.min(frame.width - width, offset + (offset > frame.width / 2 ? -width - 8 : 8))),
      top: rect.top - frame.top + 16,
    });
    onSelect?.(index);
  }

  return <div className="bar-chart" ref={container} onPointerLeave={e => { if (e.pointerType !== "touch") setTip(null); }}>
    <div className="bar-chart-scroll" onScroll={() => setTip(null)}>
      <div className="bar-chart-grid" style={{gridTemplateColumns: `repeat(${Math.max(1,bars.length)}, minmax(var(--bar-min,42px),1fr))`}}>
        <ol aria-label={title}>
          {bars.map((bar, index) => <li key={bar.id} data-selected={selected === undefined ? active?.id === bar.id : selected === index}>
            <button type="button" aria-label={`${title}, ${bar.period}, ${valueText(bar)}`}
              aria-describedby={active?.id === bar.id ? tipId : undefined} aria-pressed={onSelect ? selected === index : undefined}
              onPointerMove={e => { if (e.pointerType === "mouse") inspect(index,e.currentTarget,e.clientX); }}
              onPointerDown={e => inspect(index,e.currentTarget,e.clientX)}
              onFocus={e => inspect(index,e.currentTarget)} onBlur={() => setTip(null)}
              onClick={e => { inspect(index,e.currentTarget); onActivate?.(index); }}
              onKeyDown={e => {
                if (e.key === "Escape") { setTip(null); return; }
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                e.preventDefault();
                const item = e.currentTarget.parentElement;
                const next = e.key === "ArrowLeft" ? item?.previousElementSibling : item?.nextElementSibling;
                next?.querySelector("button")?.focus();
              }}>
              <span className="bar-value">{bar.value === null ? "—" : format(bar.value) + (unit === "%" ? "%" : "")}</span>
              <span className="bar-track" aria-hidden="true">
                {target != null && <i className="bar-target" style={{bottom: target / scale * 100 + "%"}} />}
                {bar.value !== null ? <i className="bar-fill" data-partial={bar.partial} style={{height: bar.value / scale * 100 + "%"}} /> : "—"}
              </span>
              <span className="bar-label">{bar.label}{bar.note && <small>{bar.note}</small>}</span>
            </button>
          </li>)}
        </ol>
        {groups.map((group, index) => <small className="bar-group" key={index} style={{gridColumn: "span " + group.count}}>{group.name}</small>)}
      </div>
    </div>
    {active && tip && <div id={tipId} role="tooltip" className="ladder-tooltip bar-tooltip" style={{left:tip.left, top:tip.top}}>
      <strong>{valueText(active)}</strong><span>{active.period}</span>
      {active.detail && <small>{active.detail}</small>}
      {(active.note || active.partial) && <small>{active.note || "Cobertura parcial"}</small>}
    </div>}
  </div>;
}
