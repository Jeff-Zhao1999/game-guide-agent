import * as getSteamDiscounts from "./get-steam-discounts";
import * as searchGuides from "./search-guides";

const allTools = [searchGuides, getSteamDiscounts];

export const tools = allTools.map((tool) => tool.definition);

export async function runTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case "search_guides":
      return searchGuides.run({
        game: typeof args.game === "string" ? args.game : undefined,
        keyword: typeof args.keyword === "string" ? args.keyword : undefined,
      });
    case "get_steam_discounts":
      return getSteamDiscounts.run({
        keyword: typeof args.keyword === "string" ? args.keyword : undefined,
      });
    default:
      return { error: `没有这个工具：${name}` };
  }
}