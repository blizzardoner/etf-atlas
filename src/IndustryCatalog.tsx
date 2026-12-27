import { useState, type ReactNode } from "react";
import type { Instrument } from "./types";
import "./industry.css";

interface Fund {
  code: string;
  name: string;
  theme: string;
  sector: string;
  indexCode: string;
  indexName: string;
  aum: number;
  turn: number;
}
export interface CatalogSnapshot {
  date: string;
  items: Fund[];
}

interface ComparisonControls {
  instruments: Instrument[];
  selected: string[];
  toggle: (id: string) => void;
  showPrice: () => void;
}

const minimumAum = 10; // 亿元

// Fix membership before applying any UI filters: searching a runner-up must
// never promote it to the representative of its theme.
export function industryLeaders(items: Fund[]) {
  const ranked = items
    .filter((f) => Number.isFinite(f.aum) && f.aum >= minimumAum)
    .sort((a, b) => b.aum - a.aum || b.turn - a.turn || a.code.localeCompare(b.code));
  const leaders = new Map<string, Fund>();
  for (const fund of ranked) {
    if (!leaders.has(fund.theme)) leaders.set(fund.theme, fund);
  }
  return [...leaders.values()];
}

export function IndustryBrowser({ date, items, comparison }: CatalogSnapshot & { comparison?: ComparisonControls }) {
  const leaders = industryLeaders(items);
  const quotes = new Map(comparison?.instruments.map((i) => [i.symbol, i]));
  const [sector, setSector] = useState("");
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<"aum" | "turn">("aum");
  const sectors = [...new Set(leaders.map((f) => f.sector))].sort((a, b) => a.localeCompare(b, "zh"));
  const term = query.toLowerCase().trim();
  const rows = leaders.filter((f) => (!sector || f.sector === sector) &&
    [f.name, f.code, f.indexName, f.indexCode, f.sector, f.theme].some((s) => s.toLowerCase().includes(term)),
  ).sort((a, b) => b[order] - a[order]);
  return (
    <section className="industry-atlas" aria-label="A股行业精选">
      <div className="ia-label">ETF ATLAS　/　行业研究　·　规模快照 {date}</div>
      <h2>A股行业 <span>ETF</span></h2>
      <p>{sectors.length} 个大类 · {leaders.length} 个细分方向。每个方向仅保留规模最大且不低于 {minimumAum} 亿元的 ETF。</p>
      <div className="ia-tools">
        <input type="search" placeholder="搜索代码、名称、方向或指数" aria-label="搜索行业 ETF" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="行业大类" value={sector} onChange={(e) => setSector(e.target.value)}>
          <option value="">全部行业</option>
          {sectors.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select aria-label="行业排序" value={order} onChange={(e) => setOrder(e.target.value as typeof order)}>
          <option value="aum">规模优先</option><option value="turn">成交额优先</option>
        </select>
      </div>
      <p>规模按份额 × 净值估算，成交额为快照当日值。单位：亿元。</p>
      <div className="ia-hint">勾选后可与全球市场同图比较 · 价格涨跌幅<a href="#comparison">查看趋势 ↑</a></div>
      <div className="ia-line ia-header"><span>对比</span><span>基金 · {rows.length} 只</span><span>规模</span><span>成交额</span></div>
      <ul>{rows.map((f) => {
        const quote = quotes.get(f.code);
        const checked = !!quote && comparison?.selected.includes(quote.id);
        return <li className="ia-line" key={f.code}>
          <label className="row-check">
            <input type="checkbox" aria-label={`Compare ${f.code}`} checked={!!checked}
              disabled={!quote || quote.status === "unavailable"}
              onChange={() => { if (quote) comparison?.toggle(quote.id); }} />
          </label>
          <a target="_blank" rel="noreferrer" href={`https://fundf10.eastmoney.com/jbgk_${f.code}.html`}>
            <small>{f.sector}　/　{f.theme}</small><strong><b>{f.code}</b> {f.name} ↗</strong>
            <small>{f.indexCode} · {f.indexName}</small>
            <small>{!quote || quote.status === "unavailable" ? "日线不可用" : `日线至 ${quote.lastDate}${quote.status === "stale" ? " · 滞后" : ""}`}</small>
          </a>
          <span>{f.aum.toFixed(2)}</span><span>{f.turn < 0.01 ? "<0.01" : f.turn.toFixed(2)}</span>
        </li>;
      })}</ul>
      {!rows.length && <p role="status">没有匹配的行业 ETF，请调整搜索或大类。</p>}
      <p>沪深交易所 ETF 名录及份额 · 天天基金净值及跟踪标的 · 腾讯行情。按跟踪指数人工归类，含产业主题，不含沪港深混合指数、宽基及纯风格策略。</p>
    </section>
  );
}

export default function IndustryCatalog({ snapshot, comparison, children }: { snapshot?: CatalogSnapshot; comparison?: ComparisonControls; children: ReactNode }) {
  const [industry, setIndustry] = useState(false);
  if (!snapshot?.items.length) return children;
  return <>
    <nav className="ia-switch" aria-label="研究类别">
      <button aria-pressed={!industry} onClick={() => setIndustry(false)}>全球市场 · CN / US / AU</button>
      <button aria-pressed={industry} onClick={() => { comparison?.showPrice(); setIndustry(true); }}>A股行业</button>
    </nav>
    <div hidden={industry}>{children}</div>
    {industry && <IndustryBrowser {...snapshot} comparison={comparison} />}
  </>;
}
