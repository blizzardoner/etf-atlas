import type { History, Instrument } from "./types";
export function download(
  filename: string,
  text: string,
  type = "application/json",
) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadHistory(h: History) {
  download(`${h.id}-full-history.json`, JSON.stringify(h, null, 2));
}
export function safeSource(url: string): string | undefined {
  try {
    const u = new URL(url);
    return ["https:", "http:"].includes(u.protocol) ? u.href : undefined;
  } catch {
    return undefined;
  }
}
export function quoteUrl(
  item: Pick<Instrument, "symbol" | "country" | "kind">,
): string {
  const sym = item.symbol.trim();
  if (item.country === "CN") {
    if (item.kind === "index") {
      if (/^(H|93)/i.test(sym)) {
        return `https://quote.eastmoney.com/zz/2.${encodeURIComponent(sym.toUpperCase())}.html`;
      }
      return `https://quote.eastmoney.com/zs${encodeURIComponent(sym)}.html`;
    }
    const prefix = /^[56]/.test(sym) ? "sh" : "sz";
    return `https://quote.eastmoney.com/${prefix}${encodeURIComponent(sym)}.html`;
  }
  return `https://finance.yahoo.com/quote/${encodeURIComponent(sym)}/`;
}
export function quoteProviderLabel(
  item: Pick<Instrument, "country">,
): string {
  return item.country === "CN" ? "东方财富" : "Yahoo Finance";
}
