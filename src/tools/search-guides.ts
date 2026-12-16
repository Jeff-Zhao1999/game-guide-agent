import { db } from "../db";
import { guides } from "../db/schema";
import type { ToolDefinition } from "../models/deepseek";
import { logLine } from "../utils/logger";

export const definition: ToolDefinition = {
  type: "function",
  function: {
    name: "search_guides",
    description:
      "检索项目内置的精选游戏攻略知识库（覆盖艾尔登法环、杀戮尖塔2、饥荒、GTA5、维多利亚3、黑神话悟空、博德之门3、赛博朋克2077等，以及通用选购建议）。回答攻略、配装、开局、机制、阵容类问题时优先调用，先查库再用自己的知识补充。参数 game 是游戏名，keyword 是攻略关键词（如“新手配装”“新手开局”），至少填一个。",
    parameters: {
      type: "object",
      properties: {
        game: { type: "string", description: "游戏名，比如“艾尔登法环”" },
        keyword: { type: "string", description: "攻略关键词，比如“新手开局”“新手配装”" },
      },
    },
  },
};

type Args = { game?: string; keyword?: string };

export async function run(args: Args) {
  const rows = db.select().from(guides).all();
  const availableGames = Array.from(new Set(rows.map((row) => row.game)));
  const raw = `${args.game ?? ""} ${args.keyword ?? ""}`.trim();
  const tokens = raw
    .toLowerCase()
    .split(/[\s,，、。;；/]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  if (!tokens.length) {
    return { error: "至少提供 game 或 keyword 其中一个参数", availableGames };
  }

  const scored = rows
    .map((row) => {
      const game = row.game.toLowerCase();
      const title = row.title.toLowerCase();
      const tags = row.tags.toLowerCase();
      const content = row.content.toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if (game === token) score += 6;
        else if (game.includes(token) || token.includes(game)) score += 4;
        if (title.includes(token)) score += 4;
        if (tags.includes(token)) score += 2;
        if (content.includes(token)) score += 1;
      }
      return { row, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  logLine(`查询内置攻略库 --- game=${args.game ?? ""} keyword=${args.keyword ?? ""} 命中 ${scored.length} 条`);
  if (!scored.length) {
    return {
      source: "内置精选攻略库",
      matched: [],
      totalGuides: rows.length,
      availableGames,
      hint: "内置攻略库没有命中，可以用通用游戏知识回答，并说明这部分不是来自内置攻略库、具体以游戏当前版本为准。",
    };
  }

  return {
    source: "内置精选攻略库",
    totalGuides: rows.length,
    availableGames,
    matched: scored.map(({ row }) => ({
      game: row.game,
      title: row.title,
      category: row.category,
      content: row.content,
    })),
  };
}