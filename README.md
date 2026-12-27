# ETF Atlas · 全球指数

A mobile-installable Chinese-language research app comparing mainstream Chinese, US and Australian ETFs and their index benchmarks.

## 使用

正式网址：https://blizzardoner.github.io/etf-atlas/

在「多资产同图」下方选择「A股行业」，勾选一只或多只行业 ETF，再点「查看趋势」。可切回全球市场加选 ETF 或指数，已选曲线不会丢失。行业 ETF 日线与三地行情一起更新；按实际共同交易日归一到 100。进入行业页切回价格模式，不用未经核实的复权数据估算总回报。

「A股行业」是独立于 CN / US / AU 排行榜的精选目录。按细分方向选择估算规模（交易所份额 × 同日单位净值）最大的 ETF，规模须 ≥ 10 亿元；同规模时依次按当日成交额降序、代码升序取一只。先选定代表，再搜索和排序，不补入次名。`data/industry.json` 是按页面标注日期审核的入选名单（规模、成交额单位：亿元），不是三地行情的每日快照。复核名单时须从完整候选集重新筛选。

「回调监测排序」按与全球市场一致的 P75 规则，显示当前回撤、天数、历史回测次数、中位数、参考价和峰值日期。只计入行情新鲜的达标项；样本不足、数据过期或不可用不计入达标数。点「档案」查看历史回调、分红与日线下载。

行业列表默认按单日涨幅降序，也可选择近 1、3、6 个月或近 1、3、5、10 年的累计价格涨跌幅。点击「涨幅优先 / 跌幅优先」反转排序。历史不足的项目显示 — 并排在涨跌幅榜末。榜单按每只 ETF 的周期独立计算，图表则按所选资产共同可比的日期计算。

1. 在排行榜勾选多个 ETF / 指数，曲线以共同日期的 100 为起点进行比较。
2. 选择 1、3、6 个月或 1、3、5、10 年；排行榜可切换涨幅优先、跌幅优先、现金分配收益率和**回调监测评分**。
3. **价格回调监测与阈值回测**：逐只回测完整拆并调整日线，自波段高点回落 ≥5% 记入一次回调，直至收复前高或自低点反弹 ≥15% 确认结束（至少需 3 次完整样本），取历史全部完成回调的幅度与自然日数第 75 分位（P75）作为阈值。当前价格越接近或超过阈值评分越高（80 分＝触达阈值，超过阈值平滑向 100 分递增），表格中逐行展示当前回撤、P75 阈值、参考价、回测次数、中位数与高点日期。
4. 国家按上市市场区分；跨国收益按各自币种计算，不含汇率变化。
5. 分红筛选是过去 12 个月现金分配 / 最新完整交易日收盘价，不是未来收益承诺。Franking 未核实时显示未知。
6. ETF 与指数历史分开，上市时间不足的长期收益显示不可用，不拼接指数回测冒充 ETF 收益。
7. iPhone 用 Safari 打开，分享 → 添加到主屏幕。离线时可查看已缓存的行情和已加载的历史；未加载过的历史仍需联网。

更新工作流每日 UTC 07:30、10:15、22:30 运行，分别覆盖亚太及美股收盘。周末和休市日保留最后一个真实交易日，不生成虚假新报价。新旧行情按交易所日历、节假日和收盘时间校验；不以“距今天不到五天”冒充最新价格。校验失败时保留上一版线上应用与数据，缓存过期会显示滞后状态。每月独立维护 `maintenance/keepalive` 心跳分支，防止 GitHub 长期无仓库活动停用定时任务；该分支只有维护时间戳，不修改主分支、不提交每日行情。GitHub 调度可能延迟、公共接口可能限流；不承诺第三方服务无故障运行。

当 Yahoo 完整日线只缺最新已完成交易日的收盘字段时，管道会核对两个真实收盘证据：分钟接口的准确收盘时点报价，以及另一接口附带的当天收盘快照。只有代码、币种、交易日期、收盘时间和价格一致时，才补该日缺失字段，并保留补证链接及时间戳；不会把周 K 历史冒充日线，也不会猜测复权价格。证据不完整仍拒绝发布。

## Product contract

- Full obtainable daily history since each instrument's own inception; benchmark indexes are separate instruments, not backfilled ETF returns.
- One chart compares multiple selections rebased at a common start, with local-currency price and dividend-adjusted modes.
- Rankings for 1 / 3 / 6 months and 1 / 3 / 5 / 10 years. Country, ETF/index, cash distribution yield filters and ascending/descending sorting.
- Trailing 12-month cash distribution yield is **not** forecast yield, ordinary annual income, tax-adjusted yield, or franking credits. Unknown data stays unknown.
- Daily scheduled server-side ingestion; generated market snapshots are deployment artifacts, not daily code commits.
- No accounts, brokerage credentials, or trading actions. Saved selections stay on device.

## Development

```sh
npm ci
python -m pip install -r requirements.txt
python -m unittest discover -s scripts -p 'test_*.py'
python -m unittest discover -s maintenance -p 'test_*.py'
python scripts/build_data.py --strict
npm test
npm run build
npm run preview
```

数据管道建议使用 Python 3.11 的项目独立 `.venv`。生产预览启动后，运行 `node qa/industry.cjs`、`node qa/browser.cjs`、`node qa/race.cjs` 和 `node qa/details.cjs` 进行真实 Microsoft Edge 验收。若依赖的 XSHG 日历只到 2026 年，则按[上交所休市公告](https://www.sse.com.cn/disclosure/announcement/general/c/c_20261223_10841920.shtml)补足 2027 年，校验包含跨年及节假日；超出供应商已知日历会暂停发布，而不是猜测交易日。更新兼容版日历依赖后可以恢复。

See `CONTRACT.md` for schema and calculation rules. Production deployment is GitHub Pages via Actions. Public market-data providers can throttle, revise, or omit records; coverage and stale-data flags are shown rather than silently manufacturing observations. Data is for personal research and not suitable for order execution; upstream data rights and redistribution terms still apply.
