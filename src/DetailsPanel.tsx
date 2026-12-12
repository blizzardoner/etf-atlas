import { useEffect, useRef } from "react";
import { Download, ExternalLink, RefreshCw, X } from "lucide-react";
import type { History, Instrument, PullbackZone } from "./types";
import {
  downloadHistory,
  quoteProviderLabel,
  quoteUrl,
  safeSource,
} from "./downloads";
const pct = (v: number | null) =>
  v === null ? "未知" : `${(v * 100).toFixed(2)}%`;
const fmtDepth = (v: number) => `-${(v * 100).toFixed(1)}%`;
const fmtPrice = (v: number, item: Instrument) =>
  v.toFixed(item.country === "CN" && item.kind === "etf" ? 3 : 2);
const ZONE_LABEL: Record<PullbackZone, string> = {
  exceeded: "已达/超阈值",
  approaching: "接近阈值",
  pullback: "回调观察中",
  "near-peak": "接近前高",
};
export default function DetailsPanel({
  item,
  history,
  error,
  loading,
  close,
  retry,
}: {
  item: Instrument;
  history?: History;
  error?: string;
  loading: boolean;
  close: () => void;
  retry: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null),
    closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null,
      overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
      if (e.key === "Tab") {
        const els = panel.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],input,select,[tabindex="0"]',
        );
        if (!els?.length) return;
        const first = els[0],
          last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [close]);
  const dividends = history?.dividends;
  return (
    <div
      className="drawer-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        className="detail-drawer"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
      >
        <div className="drawer-top">
          <span className="eyebrow">INSTRUMENT BRIEF / 资产档案</span>
          <button
            className="icon-button"
            ref={closeButton}
            onClick={close}
            aria-label="Close details"
          >
            <X size={21} />
          </button>
        </div>
        <h2 id="detail-title">
          <a
            className="detail-quote-title"
            href={quoteUrl(item)}
            target="_blank"
            rel="noopener noreferrer"
            title={`在${quoteProviderLabel(item)}查看 ${item.symbol} 行情`}
          >
            {item.symbol}
            <ExternalLink size={15} />
          </a>
          <span className={`country-chip ${item.country}`}>{item.country}</span>
        </h2>
        <p className="detail-name">{item.name}</p>
        <div className="detail-tags">
          <span>{item.kind === "etf" ? "交易所交易基金" : "价格指数"}</span>
          <span>{item.currency}</span>
          <span className={`status ${item.status}`}>
            {
              { fresh: "已更新", stale: "数据滞后", unavailable: "不可用" }[
                item.status
              ]
            }
          </span>
        </div>
        <p className="benchmark-note">
          跟踪基准 <strong>{item.benchmark}</strong>
        </p>
        <div className="detail-metrics">
          <div>
            <span>最近收盘</span>
            <strong>
              {item.close?.toFixed(
                item.country === "CN" && item.kind === "etf" ? 3 : 2,
              ) ?? "—"}
            </strong>
            <small>
              {item.lastDate} · {item.currency}
            </small>
          </div>
          <div>
            <span>过去 12 个月现金收益率</span>
            <strong>{pct(item.cashYield)}</strong>
            <small>历史分配，不是未来预测</small>
          </div>
          <div>
            <span>Franking · 抵税比例</span>
            <strong>
              {item.frankingRate === null
                ? "抵税比例未知"
                : pct(item.frankingRate)}
            </strong>
            <small>未知不等于 0，不估算税后回报</small>
          </div>
          <div>
            <span>历史覆盖</span>
            <strong>
              {(history?.coverage.count ?? item.count).toLocaleString()}{" "}
              <small>交易日</small>
            </strong>
            <small>
              {history?.coverage.firstDate ?? item.firstDate} →{" "}
              {history?.coverage.lastDate ?? item.lastDate}
            </small>
          </div>
        </div>
        {item.error && (
          <p className="notice" role="alert">
            {item.error}
          </p>
        )}
        <section className="detail-section">
          <div className="detail-section-head">
            <h3>历史回调回测与价格监测</h3>
            <span>P75 历史回调阈值</span>
          </div>
          {item.pullbackMonitor ? (
            <>
              <div className="pullback-detail-grid">
                <div>
                  <span>监测评分</span>
                  <strong className={`pullback-score ${item.pullbackMonitor.zone}`}>
                    {item.pullbackMonitor.score.toFixed(1)}
                    <small> / 100</small>
                  </strong>
                  <small>{ZONE_LABEL[item.pullbackMonitor.zone]}</small>
                </div>
                <div>
                  <span>当前回调</span>
                  <strong>
                    {fmtDepth(item.pullbackMonitor.currentDepth)}
                  </strong>
                  <small>
                    已回调 {item.pullbackMonitor.currentDays} 天 · 峰{" "}
                    {item.pullbackMonitor.peakDate}
                  </small>
                </div>
                <div>
                  <span>历史 P75 阈值</span>
                  <strong>
                    {fmtDepth(item.pullbackMonitor.depthThreshold)}
                  </strong>
                  <small>
                    时间阈值 {item.pullbackMonitor.daysThreshold} 天 · 样本{" "}
                    {item.pullbackMonitor.sampleCount} 次
                  </small>
                </div>
                <div>
                  <span>阈值参考价</span>
                  <strong>
                    {fmtPrice(item.pullbackMonitor.targetPrice, item)}
                  </strong>
                  <small>
                    前高 {fmtPrice(item.pullbackMonitor.peakPrice, item)}{" "}
                    {item.currency}
                  </small>
                </div>
              </div>
              <p>
                回测规则：全历史拆并调整日线中，自波段高点回落 ≥
                {Math.round(item.pullbackMonitor.rule.minDrop * 100)}%
                记入回调，直至收复前高或自低点反弹 ≥
                {Math.round(item.pullbackMonitor.rule.reboundConfirm * 100)}%
                确认结束。共得到 {item.pullbackMonitor.sampleCount}{" "}
                次完整回调：中位数（P50）为{" "}
                {fmtDepth(item.pullbackMonitor.medianDepth)} /{" "}
                {item.pullbackMonitor.medianDays} 天，第 75 分位（P75）为{" "}
                {fmtDepth(item.pullbackMonitor.depthThreshold)} /{" "}
                {item.pullbackMonitor.daysThreshold} 天，历史最大为{" "}
                {fmtDepth(item.pullbackMonitor.maxDepth)} /{" "}
                {item.pullbackMonitor.maxDays} 天。
              </p>
              <p>
                评分推导：幅度比 {item.pullbackMonitor.depthRatio.toFixed(2)} ×
                65% + 受幅度约束时间比（原始{" "}
                {item.pullbackMonitor.timeRatio.toFixed(2)}）× 35% = 综合比{" "}
                {item.pullbackMonitor.combinedRatio.toFixed(2)} →{" "}
                {item.pullbackMonitor.score.toFixed(1)} 分（1.0 为 80
                分，超阈值后向 100 分递增）。
              </p>
              {!!item.pullbackMonitor.recentEpisodes.length && (
                <div className="dividend-scroll">
                  <table className="pullback-episodes-table">
                    <thead>
                      <tr>
                        <th>近期回调区间</th>
                        <th>幅度</th>
                        <th>天数</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...item.pullbackMonitor.recentEpisodes]
                        .reverse()
                        .map((ep, idx) => (
                          <tr key={`${ep.peakDate}-${ep.troughDate}-${idx}`}>
                            <td>
                              {ep.peakDate} → {ep.troughDate}
                            </td>
                            <td className="negative">{fmtDepth(ep.depth)}</td>
                            <td>{ep.days}天</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div className="unknown-box">
              历史回调样本不足
              <p>
                至少需要 3 次已确认的历史回调（≥5%回落）且份额拆并基准可验证，才计算历史阈值与评分。
              </p>
            </div>
          )}
        </section>
        <section className="detail-section">
          <h3>来源与口径</h3>
          <div className="detail-links">
            <a
              className="source-link"
              href={quoteUrl(item)}
              target="_blank"
              rel="noopener noreferrer"
            >
              在 {quoteProviderLabel(item)} 查看行情 <ExternalLink size={14} />
            </a>
            <a
              className="source-link"
              href={safeSource(item.sourceUrl)}
              target="_blank"
              rel="noopener noreferrer"
            >
              打开原始价格来源 <ExternalLink size={14} />
            </a>
          </div>
          {history && (
            <>
              <p>获取时间：{history.retrievedAt}</p>
              <p>
                {history.adjustment === "provider-adjusted-close"
                  ? "价格已按份额拆并调整；总回报采用供应商复权收盘价，仅在确实可用时展示。"
                  : history.adjustment === "split-normalized-price"
                    ? "价格涨跌幅已按份额拆并调整，不含现金分红。原始成交价格保留在完整历史下载中。"
                    : "价格收益不包含现金分红；无可验证的总回报数据。"}
              </p>
              <p>
                {history.coverage.complete
                  ? "来源声明的完整日线历史"
                  : "覆盖不完整：" +
                    (history.coverage.reason ?? "上游来源存在缺口")}
              </p>
              {!!history.splits.length && (
                <p>
                  记录到 {history.splits.length}{" "}
                  次份额拆并事件；明细保留在下载文件。
                </p>
              )}
            </>
          )}
        </section>
        <section className="detail-section">
          <div className="detail-section-head">
            <h3>现金分红明细</h3>
            <span>除息日 · 每份金额</span>
          </div>
          {loading && !history ? (
            <p className="loading-inline" role="status">
              <RefreshCw className="spin" size={16} /> 正在读取完整历史…
            </p>
          ) : error && !history ? (
            <div role="alert">
              <p>{error}</p>
              <button className="primary" onClick={retry}>
                重试历史数据
              </button>
            </div>
          ) : dividends === null || item.dividendStatus === "unavailable" ? (
            <div className="unknown-box">
              分红历史不可用
              <p>上游未提供可验证的分红事件。现金收益率缺失不代表没有分红。</p>
            </div>
          ) : dividends?.length ? (
            <div className="dividend-scroll">
              <table className="dividend-table">
                <thead>
                  <tr>
                    <th>除息日</th>
                    <th>每份分配 · {item.currency}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...dividends].reverse().map((d, i) => (
                    <tr key={`${d.date}-${i}`}>
                      <td>{d.date}</td>
                      <td>
                        {d.amount.toLocaleString("en-US", {
                          maximumFractionDigits: 6,
                        })}
                        {d.sourceUrl && (
                          <a
                            href={safeSource(d.sourceUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Dividend source ${d.date}`}
                          >
                            <ExternalLink size={12} />
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : history ? (
            <div className="unknown-box">
              {item.dividendStatus === "no-distributions"
                ? "来源明确报告无现金分配。"
                : "来源事件列表为空；不将缺失解读为零收益。"}
            </div>
          ) : null}
        </section>
        <div className="drawer-download">
          <button
            className="primary"
            aria-label="Download full history JSON"
            disabled={!history}
            onClick={() => history && downloadHistory(history)}
          >
            <Download size={17} /> 下载完整日线与分红 JSON
          </button>
          <p>
            包含全部历史、现金分配、拆并、覆盖与来源元数据。下载不受图表周期或缩放限制。
          </p>
        </div>
      </div>
    </div>
  );
}
