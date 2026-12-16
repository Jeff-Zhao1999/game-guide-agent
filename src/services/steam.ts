// Steam 官方商店公开接口封装（国区价格 + 简体中文）。
// 说明：这里只调用 Steam 自己公开的商店接口，不抓取小黑盒等第三方 App 的私有数据。
// - 综合折扣榜：/api/featuredcategories（specials 栏目）
// - 按游戏名查价：/api/storesearch（搜索候选，带国区价格）
// 所有价格字段单位都是「分」，前端和模型工具负责格式化成元。

export type DiscountItem = {
  appId: number;
  name: string;
  discountPercent: number;
  // 单位：分，null 表示该游戏暂无价格信息（未发售/免费等）
  originalPrice: number | null;
  finalPrice: number | null;
  currency: string;
  image: string | null;
  url: string;
};

export type DiscountResult = {
  source: string;
  region: string;
  mode: "specials" | "search";
  keyword?: string;
  updatedAt: string;
  items: DiscountItem[];
};

type RawSpecialItem = {
  id?: number;
  name?: string;
  discounted?: boolean;
  discount_percent?: number;
  original_price?: number | null;
  final_price?: number | null;
  currency?: string;
  header_image?: string;
  large_capsule_image?: string;
  small_capsule_image?: string;
};

type FeatureCategoriesResponse = {
  specials?: { items?: RawSpecialItem[] };
};

type StoreSearchItem = {
  id?: number;
  name?: string;
  price?: { currency?: string; initial?: number; final?: number } | null;
  tiny_image?: string;
};

type StoreSearchResponse = {
  total?: number;
  items?: StoreSearchItem[];
};

const TIMEOUT_MS = 9_000;
const SPECIALS_TTL_MS = 10 * 60 * 1000;
const SEARCH_TTL_MS = 5 * 60 * 1000;

let specialsCache: { expires: number; items: DiscountItem[] } | null = null;
const searchCache = new Map<string, { expires: number; items: DiscountItem[] }>();

async function fetchJson<T>(url: string): Promise<T> {
  let lastError: unknown;
  // 海外商店接口偶尔会抖动，重试一次
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const resp = await fetch(url, {
        headers: {
          accept: "application/json,text/plain,*/*",
          "accept-language": "zh-CN,zh;q=0.9",
          "user-agent": "Mozilla/5.0 (compatible; GameGuideAssistant/1.0)",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!resp.ok) throw new Error(`Steam 返回 HTTP ${resp.status}`);
      return (await resp.json()) as T;
    } catch (error) {
      lastError = error;
    }
  }
  const reason = lastError instanceof Error ? lastError.message : "网络异常";
  throw new Error(`Steam 商店接口暂时不可用：${reason}`);
}

function steamAppImage(appId: number) {
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`;
}

function normalizeSpecial(item: RawSpecialItem): DiscountItem | null {
  const appId = Number(item.id);
  const name = typeof item.name === "string" ? item.name.trim() : "";
  const discountPercent = Math.abs(Math.trunc(Number(item.discount_percent ?? 0)));
  if (!Number.isFinite(appId) || appId <= 0 || !name || discountPercent <= 0) return null;
  return {
    appId,
    name,
    discountPercent,
    originalPrice: typeof item.original_price === "number" ? item.original_price : null,
    finalPrice: typeof item.final_price === "number" ? item.final_price : null,
    currency: item.currency ?? "CNY",
    image: item.header_image ?? item.large_capsule_image ?? item.small_capsule_image ?? steamAppImage(appId),
    url: `https://store.steampowered.com/app/${appId}/`,
  };
}

async function fetchSpecials(force: boolean): Promise<DiscountItem[]> {
  const now = Date.now();
  if (!force && specialsCache && specialsCache.expires > now) return specialsCache.items;
  const url = "https://store.steampowered.com/api/featuredcategories?cc=cn&l=schinese";
  const data = await fetchJson<FeatureCategoriesResponse>(url);
  const items = (data.specials?.items ?? [])
    .map(normalizeSpecial)
    .filter((item): item is DiscountItem => item !== null);
  specialsCache = { expires: now + SPECIALS_TTL_MS, items };
  return items;
}

async function fetchSearch(keyword: string, force: boolean): Promise<DiscountItem[]> {
  const key = keyword.trim().toLowerCase();
  const now = Date.now();
  const hit = searchCache.get(key);
  if (!force && hit && hit.expires > now) return hit.items;
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(keyword)}&cc=cn&l=schinese`;
  const data = await fetchJson<StoreSearchResponse>(url);
  const items = (data.items ?? [])
    .slice(0, 6)
    .map((item): DiscountItem | null => {
      const appId = Number(item.id);
      const name = typeof item.name === "string" ? item.name.trim() : "";
      if (!Number.isFinite(appId) || appId <= 0 || !name) return null;
      const price = item.price;
      const initial = typeof price?.initial === "number" ? price.initial : null;
      const final = typeof price?.final === "number" ? price.final : null;
      const discountPercent =
        initial !== null && final !== null && initial > 0 && final < initial
          ? Math.round(((initial - final) / initial) * 100)
          : 0;
      return {
        appId,
        name,
        discountPercent,
        originalPrice: initial,
        finalPrice: final,
        currency: price?.currency ?? "CNY",
        image: item.tiny_image ?? steamAppImage(appId),
        url: `https://store.steampowered.com/app/${appId}/`,
      };
    })
    .filter((item): item is DiscountItem => item !== null);
  searchCache.set(key, { expires: now + SEARCH_TTL_MS, items });
  return items;
}

export async function searchSteamDiscounts(keyword?: string, force = false): Promise<DiscountResult> {
  const term = (keyword ?? "").trim();
  if (term) {
    const items = await fetchSearch(term, force);
    return {
      source: "Steam 商店（官方公开接口）",
      region: "CN",
      mode: "search",
      keyword: term,
      updatedAt: new Date().toISOString(),
      items,
    };
  }
  const items = await fetchSpecials(force);
  return {
    source: "Steam 商店（官方公开接口）",
    region: "CN",
    mode: "specials",
    updatedAt: new Date().toISOString(),
    items,
  };
}

export function formatYuan(cents: number | null, currency: string) {
  if (cents === null) return null;
  const value = (cents / 100).toFixed(2);
  if (currency === "CNY") return `¥${value}`;
  return `${currency} ${value}`;
}