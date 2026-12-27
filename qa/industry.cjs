// Run against the production build or GitHub Pages with real daily histories.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const catalog = require('../data/industry.json');
const base = (process.argv[2] || 'http://127.0.0.1:4173/').replace(/\/?$/, '/');

async function verify(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const snapshot = page.waitForResponse(r => r.url().endsWith('/data/market.json'));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const market = await (await snapshot).json();
  const codes = catalog.items.map(f => f.code);
  assert.deepEqual(market.industry.map(i => i.symbol), codes);
  assert(market.industry.every(i => i.status === 'fresh' && i.count > 1));
  assert(!market.instruments.some(i => codes.includes(i.symbol)));
  const check = symbol => page.getByLabel('Compare ' + symbol, { exact: true });
  const sectors = page.getByRole('button', { name: 'A股行业' });
  const global = page.getByRole('button', { name: /全球市场/ });
  const symbols = ['510300', 'SPY', 'VHY.AX', '512880', '159992'];
  for (const symbol of symbols.slice(0, 3)) await check(symbol).check();
  await sectors.click();
  const list = page.locator('.industry-atlas');
  assert.equal(await list.locator('li input:enabled').count(), codes.length);
  assert.deepEqual(await list.locator('li b').allTextContents(), codes);
  assert.equal(await page.locator('tbody tr:visible').count(), 0);
  assert(await list.locator('label.row-check').evaluateAll(ls => ls.every(l => l.offsetHeight >= 44 && l.offsetWidth >= 44)));
  const search = page.getByLabel('搜索行业 ETF');
  for (const symbol of symbols.slice(3)) {
    await search.fill(symbol);
    await check(symbol).check();
  }
  await search.fill('');
  await list.getByRole('link', { name: /查看趋势/ }).click();
  const verifyPlot = async () => {
    await page.getByTestId('comparison-end-cn-159992').waitFor({ timeout: 60000 });
    const chart = page.locator('.chart-container');
    await chart.locator('svg').first().waitFor();
    await chart.locator('svg path[stroke-width="2.3"]').nth(symbols.length - 1).waitFor({state:'attached'});
    assert.equal(await chart.count(), 1);
    const label = await chart.getAttribute('aria-label');
    for (const symbol of symbols) assert(label.includes(symbol), label);
    assert.equal(await page.locator('[data-testid^="comparison-end-"]').count(), symbols.length);
    assert(await page.evaluate(w => innerWidth === w && document.documentElement.scrollWidth <= w, width));
    const lines = await chart.locator('svg path[stroke]').evaluateAll(paths => new Set(paths.filter(p => (p.getAttribute('d') || '').length > 500).map(p => p.getAttribute('stroke'))).size);
    assert(lines >= symbols.length, `Expected SVG trend lines, got ${lines}`);
  };
  await verifyPlot();
  await page.getByLabel('Chart period 3Y', { exact: true }).click();
  await global.click();
  assert(await check('SPY').isChecked());
  await verifyPlot();
  await page.locator('#comparison').screenshot({path: `artifacts/industry-comparison-${width}.png`});
  await page.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((_, reject) => setTimeout(() => reject(Error('No service worker')), 20000))]));
  // First navigation predates the service worker; warm the data cache under its control.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await verifyPlot();
  assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await verifyPlot();
  await sectors.click();
  assert(await check('512880').isChecked());
  await check('512880').uncheck();
  await page.getByTestId('comparison-end-cn-512880').waitFor({ state: 'detached' });
  await page.getByTestId('comparison-end-cn-159992').waitFor();
  assert.deepEqual(errors, []);
  console.log({ base, width, global: market.instruments.length, industry: codes.length, symbols, offline: true });
  await context.close();
}
(async () => {
  const browser = await chromium.launch({channel: 'msedge', headless: true});
  try { for (const width of [390, 1280]) await verify(browser, width); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
