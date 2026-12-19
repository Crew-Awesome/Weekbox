import { invoke } from "@tauri-apps/api/core";
import { GAMEBANANA_BROWSE_CATEGORIES } from "core/constants/gamebananaCategories";
import type { CarouselCardItem } from "core/types/carousel";

export interface BrowseCategorySection {
  id: number;
  title: string;
  icon?: string;
  items: CarouselCardItem[];
}

interface FeaturedModDto {
  id: number;
  title: string;
  author: string;
  authorAvatar: string | null;
  image: string;
  url: string;
  period: string | null;
}

interface CategoryModsSectionDto {
  id: number;
  title: string;
  mods: FeaturedModDto[];
}

interface GbTopSubRecord {
  _idRow: number;
  _sName?: string;
  _sImageUrl?: string;
  _sThumbnailUrl?: string;
  _sProfileUrl?: string;
  _sPeriod?: string;
  _aSubmitter?: {
    _sName?: string;
    _sAvatarUrl?: string;
  };
}

interface GbModIndexRecord {
  _idRow: number;
  _sName?: string;
  _sProfileUrl?: string;
  _aSubmitter?: {
    _sName?: string;
    _sAvatarUrl?: string;
  };
  _aPreviewMedia?: {
    _aImages?: {
      _sBaseUrl?: string;
      _sFile530?: string;
      _sFile220?: string;
      _sFile?: string;
    }[];
  };
}

interface GbModIndexResponse {
  _aRecords?: GbModIndexRecord[];
}

const PERIOD_LABELS: Record<string, string> = {
  today: "Today",
  week: "This Week",
  month: "This Month",
  "3months": "3 Months",
  "6months": "6 Months",
  year: "This Year",
  alltime: "All Time",
};

function formatPeriod(period?: string | null): string | undefined {
  if (!period) return undefined;
  const key = period.trim().toLowerCase();
  return PERIOD_LABELS[key] ?? period;
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function mapDtoToCardItem(mod: FeaturedModDto): CarouselCardItem {
  return {
    id: String(mod.id),
    title: mod.title,
    author: mod.author,
    authorAvatar: mod.authorAvatar ?? undefined,
    period: formatPeriod(mod.period),
    image: mod.image,
    url: mod.url,
  };
}

async function fetchFeaturedFromWeb(): Promise<CarouselCardItem[]> {
  const response = await fetch("https://gamebanana.com/apiv11/Game/8694/TopSubs");
  if (!response.ok) return [];

  const records = (await response.json()) as GbTopSubRecord[];
  const seen = new Set<number>();
  const items: CarouselCardItem[] = [];

  for (const record of records) {
    const periodKey = record._sPeriod?.trim().toLowerCase() ?? "";
    if (periodKey === "alltime" || periodKey === "year") continue;

    if (seen.has(record._idRow)) continue;
    seen.add(record._idRow);

    const image = record._sImageUrl || record._sThumbnailUrl || "";
    if (!image) continue;

    items.push({
      id: String(record._idRow),
      title: record._sName?.trim() || "Untitled",
      author: record._aSubmitter?._sName?.trim() || "Anonymous",
      authorAvatar: record._aSubmitter?._sAvatarUrl || undefined,
      period: formatPeriod(record._sPeriod),
      image,
      url: record._sProfileUrl || "",
    });
  }

  return items;
}

async function fetchCategoryFromWeb(
  categoryId: number,
  limit = 15,
): Promise<CarouselCardItem[]> {
  const response = await fetch(
    `https://gamebanana.com/apiv11/Mod/Index?_nPerpage=${limit}&_aFilters[Generic_Category]=${categoryId}`,
  );
  if (!response.ok) return [];

  const payload = (await response.json()) as GbModIndexResponse;
  const records = payload._aRecords ?? [];
  const items: CarouselCardItem[] = [];

  for (const record of records) {
    const firstImg = record._aPreviewMedia?._aImages?.[0];
    const base = firstImg?._sBaseUrl ?? "";
    const file =
      firstImg?._sFile530 || firstImg?._sFile220 || firstImg?._sFile || "";
    if (!base || !file) continue;

    items.push({
      id: String(record._idRow),
      title: record._sName?.trim() || "Untitled",
      author: record._aSubmitter?._sName?.trim() || "Anonymous",
      authorAvatar: record._aSubmitter?._sAvatarUrl || undefined,
      image: `${base}/${file}`,
      url: record._sProfileUrl || "",
    });
  }

  return items;
}

export const gamebananaService = {
  async getFeaturedMods(): Promise<CarouselCardItem[]> {
    if (!isTauriRuntime()) {
      return fetchFeaturedFromWeb();
    }

    const records = await invoke<FeaturedModDto[]>("get_featured_mods");
    return records.map(mapDtoToCardItem);
  },

  async getBrowseSections(): Promise<BrowseCategorySection[]> {
    const iconById = new Map(
      GAMEBANANA_BROWSE_CATEGORIES.map((category) => [category.id, category.icon]),
    );

    if (!isTauriRuntime()) {
      return Promise.all(
        GAMEBANANA_BROWSE_CATEGORIES.map(async (category) => ({
          id: category.id,
          title: category.title,
          icon: category.icon,
          items: await fetchCategoryFromWeb(category.id).catch(() => []),
        })),
      );
    }

    const sections = await invoke<CategoryModsSectionDto[]>("get_browse_sections");
    return sections.map((section) => ({
      id: section.id,
      title: section.title,
      icon: iconById.get(section.id),
      items: section.mods.map(mapDtoToCardItem),
    }));
  },
};
