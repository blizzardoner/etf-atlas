import { useState, type ReactNode } from "react";
import { PERIODS, type Instrument, type SortKey } from "./types";
import { compareMetric, pct } from "./domain";
import { PullbackGuide, PullbackSummary } from "./PullbackSummary";
import { quoteUrl } from "./downloads";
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
  openDetails: (id: string) => void;
}

const minimumAum = 10; // 亿元
type IndustryOrder = "aum" | "turn" | SortKey;
const periodLabel = (p: string) => `近${parseInt(p, 10)}${p.endsWith("m") ? "个月" : "年"}`;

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
  const [order, setOrder] = useState<IndustryOrder>("dailyChange");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const descending = direction === "desc";
  const bySize = order === "aum" || order === "turn";
  const byChange = !bySize && order !== "pullbackScore" && order !== "cashYield";
  const period = byChange ? order : "dailyChange";
  const changeLabel = period === "dailyChange" ? "单日" : periodLabel(period);
  const sectors = [...new Set(leaders.map((f) => f.sector))].sort((a, b) => a.localeCompare(b, "zh"));
  const term = query.toLowerCase().trim();
  const rows = leaders
    .filter((f) => (!sector || f.sector === sector) &&
      [f.name, f.code, f.indexName, f.indexCode, f.sector, f.theme].some((s) => s.toLowerCase().includes(term)),
    )
    .map((f) => {
      const quote = quotes.get(f.code);
      const change = !quote || quote.status === "unavailable" ? null
        : period === "dailyChange" ? quote.dailyChange : quote.returns.price[period];
      const fresh = quote?.status === "fresh";
      const score = fresh ? quote.pullbackMonitor?.score ?? null : null;
      const cash = fresh ? quote.cashYield : null;
      const metric = bySize ? f[order] : order === "pullbackScore" ? score
        : order === "cashYield" ? cash : change;
      return { f, quote, change, metric, score, cash };
    })
    .sort((a, b) => compareMetric(a.metric, b.metric, direction) || a.f.code.localeCompare(b.f.code));
  const scored = rows.filter((r) => r.score != null).length;
  const triggered = rows.filter((r) => r.score != null && r.score >= 80).length;
  const dates = [...new Set(rows.map(({quote}) => quote?.lastDate).filter(Boolean))];
  const freshCount = rows.filter((r) => r.quote?.status === "fresh").length;
  return (
    <section className="industry-atlas" aria-label="A股行业精选">
      <div className="ia-label">ETF ATLAS　/　行业研究　·　{dates.length === 1 ? `行情截至 ${dates[0]}` : "交易日见各基金"}</div>
      <h2>A股行业 <span>ETF</span></h2>
      <p>{sectors.length} 个大类 · {leaders.length} 个方向 · 规模第一且 ≥ {minimumAum} 亿元<br />规模与成交额：{date} 快照（亿元）</p>
      <div className="ia-tools">
        <input type="search" placeholder="搜索代码、名称、方向或指数" aria-label="搜索行业 ETF" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="行业大类" value={sector} onChange={(e) => setSector(e.target.value)}>
          <option value="">全部行业</option>
          {sectors.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select aria-label="行业排序" value={order} onChange={(e) => setOrder(e.target.value as typeof order)}>
          <option value="dailyChange">单日涨跌幅</option>
          <option value="pullbackScore">回调监测评分</option>
          {PERIODS.map((p) => <option key={p} value={p}>{periodLabel(p)}涨跌幅</option>)}
          <option value="cashYield">现金收益率</option>
          <option value="aum">基金规模</option><option value="turn">成交额</option>
        </select>
        <button type="button" className="ia-direction" onClick={() => setDirection(descending ? "asc" : "desc")}>
          {byChange ? (descending ? "涨幅优先" : "跌幅优先") : (descending ? "从高到低" : "从低到高")} {descending ? "↓" : "↑"}
        </button>
      </div>
      <div className="ia-monitor-bar">
        <button type="button" className={`pullback-quick-btn${order === "pullbackScore" ? " active" : ""}`}
          onClick={() => { setOrder("pullbackScore"); setDirection("desc"); }}>
          回调监测排序 · {triggered} 项达阈值
        </button>
        <span aria-live="polite">{freshCount}/{rows.length} 已更新 · {scored} 项可评分 · {freshCount - scored} 项样本不足</span>
      </div>
      <PullbackGuide />
      <div className="ia-hint">勾选后可与全球市场同图比较 · 价格涨跌幅<a href="#comparison">查看趋势 ↑</a></div>
      <div className="ia-line ia-header"><span>对比</span><span>基金 · {rows.length} 只</span><span className="ia-stats-title">规模 / 成交额</span><span>收盘<br />{changeLabel}涨跌幅</span><span className="ia-monitor-title">回调监测 · P75</span><span className="ia-info-title">档案</span></div>
      <ul>{rows.map(({ f, quote, change, cash }) => {
        const checked = !!quote && comparison?.selected.includes(quote.id);
        const turnover = f.turn < 0.01 ? "<0.01" : f.turn.toFixed(2);
        return <li className="ia-line" key={f.code}>
          <label className="row-check">
            <input type="checkbox" aria-label={`Compare ${f.code}`} checked={!!checked}
              disabled={!quote || quote.status === "unavailable"}
              onChange={() => { if (quote) comparison?.toggle(quote.id); }} />
          </label>
          <a className="ia-name" target="_blank" rel="noreferrer" href={quote ? quoteUrl(quote) : `https://fundf10.eastmoney.com/jbgk_${f.code}.html`}>
            <small>{f.sector}　/　{f.theme}</small><strong><b>{f.code}</b> {f.name} ↗</strong>
            <small>{f.indexCode} · {f.indexName}</small>
            <small>{!quote || quote.status === "unavailable" ? "日线不可用" : `日线至 ${quote.lastDate}${quote.status === "stale" ? " · 滞后" : ""}`}</small>
          </a>
          <div className="ia-stats"><span>规模 {f.aum.toFixed(2)}</span><small>成交 {turnover}</small></div>
          <div className="ia-price">
            <span>{quote?.status === "unavailable" ? "—" : quote?.close?.toFixed(3) ?? "—"}</span>
            <span className={`ia-change ${change == null ? "missing" : change > 0 ? "positive" : change < 0 ? "negative" : ""}`}>{pct(change, true)}</span>
            <small>TTM {pct(cash)}</small>
          </div>
          <div className="ia-monitor">
            {quote?.status === "fresh" ? <PullbackSummary item={quote} /> :
              <span>{quote?.status === "stale" ? "数据滞后 · 暂停监测" : "行情不可用"}</span>}
          </div>
          <button type="button" className="ia-details" aria-label={`Details ${f.code}`}
            disabled={!quote || quote.status === "unavailable"}
            onClick={() => { if (quote) comparison?.openDetails(quote.id); }}>档案</button>
        </li>;
      })}</ul>
      {!rows.length && <p role="status">没有匹配的行业 ETF，请调整搜索或大类。</p>}
      <p>行情、涨跌幅与回调评分按最新完整交易日更新。价格涨跌幅不含分红，TTM 为过去 12 个月现金收益率；缺失值不当作零。规模和成交额为 {date} 筛选快照（亿元），不参与回调评分。</p>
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
