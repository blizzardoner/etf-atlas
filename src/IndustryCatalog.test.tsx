import { it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import IndustryCatalog, { IndustryBrowser } from "./IndustryCatalog";
import { instrument } from "./test/fixtures";

it("sorts signed industry returns by day or period, keeping missing values last in both directions", async () => {
  const user = userEvent.setup();
  const items = ["512880", "512800", "159992"].map((code, n) => ({
    code, name: code, indexName: code, indexCode: code, theme: code,
    sector: n === 2 ? "医药" : "金融", aum: 100 - n, turn: 3 + n,
  }));
  const instruments = items.map(({ code }, n) => {
    const quote = instrument(code, "CN");
    quote.dailyChange = [-0.021, 0, 0.031][n];
    quote.returns.price["3y"] = [0.215, -0.07, null][n];
    return quote;
  });
  render(<IndustryBrowser date="2025-01-03" items={items} comparison={{
    instruments, selected: ["512800"], toggle: () => {}, showPrice: () => {}, openDetails: () => {},
  }} />);
  const rows = () => screen.getAllByRole("listitem");
  const order = () => rows().map((r) => within(r).getByRole("checkbox").getAttribute("aria-label"));
  expect(order()).toEqual(["Compare 159992", "Compare 512800", "Compare 512880"]);
  expect(rows()[0]).toHaveTextContent("+3.10%");
  expect(rows()[1]).toHaveTextContent("0.00%");
  await user.click(screen.getByRole("button", { name: /涨幅优先/ }));
  expect(rows()[0]).toHaveTextContent("-2.10%");
  await user.selectOptions(screen.getByLabelText("行业排序"), "3y");
  expect(order()).toEqual(["Compare 512800", "Compare 512880", "Compare 159992"]);
  expect(rows()[0]).toHaveTextContent("-7.00%");
  expect(rows()[2]).toHaveTextContent("—");
  await user.click(screen.getByRole("button", { name: /跌幅优先/ }));
  expect(order()).toEqual(["Compare 512880", "Compare 512800", "Compare 159992"]);
  expect(rows()[0]).toHaveTextContent("+21.50%");
  await user.selectOptions(screen.getByLabelText("行业大类"), "金融");
  expect(rows()).toHaveLength(2);
  expect(screen.getByLabelText("Compare 512800")).toBeChecked();
});

it("selects one size leader per theme at or above 10亿元 before any search or sorting", async () => {
  const user = userEvent.setup();
  const fund = { sector: "金融", theme: "证券", indexName: "中证全指证券公司指数", indexCode: "399975", turn: 1 };
  const items = [
    { ...fund, code: "512000", name: "券商ETF华宝", aum: 317.85, turn: 99 },
    { ...fund, code: "512880", name: "证券ETF国泰", aum: 484.99 },
    { ...fund, code: "510200", name: "上证券商ETF", indexCode: "950105", indexName: "上证证券行业指数", aum: 11 },
    { ...fund, code: "512800", name: "银行ETF华宝", theme: "银行", indexCode: "399986", indexName: "中证银行指数", aum: 10, turn: 3 },
    { ...fund, code: "516910", name: "物流ETF", sector: "交通运输", theme: "物流", aum: 9.9999 },
  ];
  render(<IndustryCatalog snapshot={{ date: "2026-12-25", items }}><div>原有市场</div></IndustryCatalog>);
  expect(screen.queryByText("512880")).toBeNull();
  await user.click(screen.getByRole("button", { name: "A股行业" }));
  expect(screen.getByText("原有市场")).not.toBeVisible();
  const result = within(screen.getByRole("list"));
  expect(result.getAllByRole("listitem")).toHaveLength(2);
  expect(result.getByText("512880")).toBeVisible();
  expect(result.getByText("512800")).toBeVisible();
  expect(screen.queryByRole("option", { name: "交通运输" })).toBeNull();
  expect(screen.queryByRole("button", { name: /每指数|全部产品/ })).toBeNull();
  await user.selectOptions(screen.getByLabelText("行业排序"), "turn");
  expect(result.getAllByRole("listitem")[0]).toHaveTextContent("512800");
  await user.type(screen.getByRole("searchbox"), "512000");
  expect(result.queryAllByRole("listitem")).toHaveLength(0);
  await user.click(screen.getByRole("button", { name: /全球市场/ }));
  expect(screen.getByText("原有市场")).toBeVisible();
});

it("leaves the market app unchanged without an industry snapshot", () => {
  render(<IndustryCatalog><div>原有市场</div></IndustryCatalog>);
  expect(screen.getByText("原有市场")).toBeVisible();
  expect(screen.queryByText("A股行业")).toBeNull();
});
