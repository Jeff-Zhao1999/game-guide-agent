import type { ToolDefinition } from "../models/deepseek";
import { formatYuan, searchSteamDiscounts } from "../services/steam";
import { logLine } from "../utils/logger";

export const definition: ToolDefinition = {
  type: "function",
  function: {
    name: "get_steam_discounts",
    description:
      "查询 Steam 商店中国区当前折扣和价格（官方公开接口实时数据）。用户问“现在打折吗/多少折/多少钱/史低/促销/折扣”时必须调用，禁止凭记忆报价。不填 keyword 返回当前 Steam 热销折扣榜；填 keyword（游戏中文名或英文名）返回该游戏的搜索结果和当前价格/折扣。",
    parameters: {
      type: "object",
      properties: {
        keyword: { type: "string", description: "游戏名，比如“黑神话悟空”“GTA5”；不填则查当前折扣榜" },
      },
    },
  },
};

type Args = { keyword?: string };

export async function run(args: Args) {
  const keyword = typeof args.keyword === "string" ? args.keyword.trim() : undefined;
  logLine(`查询 Steam 折扣 --- keyword=${keyword ?? "（热销折扣榜）"}`);
  try {
    const result = await searchSteamDiscounts(keyword);
    return {
      source: result.source,
      region: "中国区 CNY",
      mode: result.mode,
      keyword: result.keyword ?? null,
      updatedAt: result.updatedAt,
      count: result.items.length,
      items: result.items.map((item) => ({
        appId: item.appId,
        name: item.name,
        discountPercent: item.discountPercent,
        originalPrice: formatYuan(item.originalPrice, item.currency) ?? "暂无价格",
        finalPrice: formatYuan(item.finalPrice, item.currency) ?? "暂无价格",
        currency: item.currency,
        status: item.finalPrice === null ? "暂无价格（可能未发售或免费）" : item.discountPercent > 0 ? "打折中" : "当前无折扣",
        url: item.url,
      })),
      ...(result.mode === "search" && result.items.length === 0
        ? { hint: "Steam 商店没有搜到该关键词。请尝试用游戏完整官方名（带冒号、副标题）或英文名再调用一次 get_steam_discounts。" }
        : {}),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Steam 接口访问失败";
    logLine(`查询 Steam 折扣失败 --- ${message}`);
    return { error: `Steam 商店接口暂时不可用，请稍后再试（${message}）` };
  }
}