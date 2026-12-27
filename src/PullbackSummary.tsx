import type { Instrument, PullbackZone } from "./types";

const labels: Record<PullbackZone, string> = {
  exceeded: "超阈值",
  approaching: "近阈值",
  pullback: "回调中",
  "near-peak": "近前高",
};
const depth = (value: number) => `${value > 0 ? "-" : ""}${(value * 100).toFixed(1)}%`;

export function PullbackSummary({ item }: { item: Instrument }) {
  const m = item.pullbackMonitor;
  if (!m || item.status === "unavailable") {
    return <span className="missing">—<small>{item.status === "unavailable" ? "行情不可用" : "样本不足"}</small></span>;
  }
  const price = (v: number) => v.toFixed(item.country === "CN" && item.kind === "etf" ? 3 : 2);
  const percentile = `P${Math.round(m.rule.quantile * 100)}`;
  const trigger = Math.round(m.rule.minDrop * 100);
  const rebound = Math.round(m.rule.reboundConfirm * 100);
  return (
    <div className="pullback-box" title={`回测 ${m.sampleCount} 次历史完整回调（≥${trigger}%回落触发，收复前高或≥${rebound}%反弹确认）的 ${percentile} 阈值：幅度 ${depth(m.depthThreshold)}（对应参考价 ${price(m.targetPrice)} ${item.currency}）、时间 ${m.daysThreshold} 天。当前自 ${m.peakDate} 高点 ${price(m.peakPrice)} 回撤 ${depth(m.currentDepth)} / ${m.currentDays} 天。`}>
      <div className="pullback-top">
        <strong className={`pullback-score ${m.zone}`}>{m.score.toFixed(1)}</strong>
        <span className={`pullback-zone ${m.zone}`}>{labels[m.zone]}</span>
        <span className="pullback-target">阈价 {price(m.targetPrice)}</span>
      </div>
      <div className="pullback-compare">
        现 {depth(m.currentDepth)}/{m.currentDays}天 · 阈 {depth(m.depthThreshold)}/{m.daysThreshold}天
      </div>
      <small className="pullback-basis">
        回测 {m.sampleCount} 次(≥{trigger}%跌) {percentile} · 中位 {depth(m.medianDepth)}/{m.medianDays}天 · 峰 {m.peakDate}
      </small>
    </div>
  );
}

export function PullbackGuide() {
  return (
    <details className="pullback-explainer">
      <summary>价格监测阈值说明：全历史回调回测第 75 分位（P75） · 越接近或超过阈值评分越高（80 分＝触达阈值）</summary>
      <p>逐只回测各资产完整拆并调整日线：从波段高点回落 ≥5% 计入一次回调，直至收复前高或自低点反弹 ≥15% 确认结束（至少需 3 次完整样本）。取历史全部完成回调的<strong>幅度第 75 分位（P75）</strong>与<strong>高点至低点自然日数第 75 分位（P75）</strong>作为该资产阈值。评分结合幅度进度（65%）与时间进度（35%，受幅度约束避免横盘误报）：综合比值达 1.0 时为 <strong>80 分</strong>，超过阈值后继续平滑向 <strong>100 分</strong> 递增，越深越久分越高。</p>
    </details>
  );
}
