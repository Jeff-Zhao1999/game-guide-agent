import { join } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { pushSQLiteSchema } from "drizzle-kit/api";
import { schema } from "./schema";

// src/db 再上两级就是项目根目录。
const file = join(import.meta.dir, "../../agent.sqlite");

const sqlite = new Database(file);
sqlite.run("PRAGMA foreign_keys = ON");

export const db = drizzle(sqlite, { schema });

// 旧版「原神小助手」的角色/武器/圣遗物表已下线，显式清理，
// 避免 drizzle-kit 在推送新表结构时因「删除表」要求交互确认（云端全新库执行无害）。
for (const legacy of ["weapon_recommendations", "artifact_recommendations", "artifacts", "weapons", "characters"]) {
  sqlite.run(`DROP TABLE IF EXISTS ${legacy}`);
}

// 表结构只写在 schema.ts 的模型上。启动时对照数据库，缺的表由 Drizzle 生成 SQL 再执行。
// drizzle-kit 的类型按 libsql 写，bun:sqlite 这份实例同样能对照模型建表。
const pushed = await pushSQLiteSchema(schema, db as unknown as Parameters<typeof pushSQLiteSchema>[1]);
if (pushed.statementsToExecute.length > 0) await pushed.apply();

const { seed } = await import("./seed");
seed();
