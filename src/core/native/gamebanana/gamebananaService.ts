import { invoke } from "@tauri-apps/api/core";
import { GAMEBANANA_BROWSE_CATEGORIES } from "core/constants/gamebananaCategories";
import type { CarouselCardItem } from "core/types/carousel";

export interface BrowseCategorySection {
  id: number;
  title: string;
  icon?: string;
  items: CarouselCardItem[];
}

export type GameBananaSort = "ripe" | "new" | "updated";

export interface GameModsPage {
  mods: CarouselCardItem[];
  totalCount: number;
}

export interface GameBananaJamsPage {
  jams: CarouselCardItem[];
  totalCount: number;
}

export interface GameBananaJamDetails {
  title: string;
  description: string;
  state?: string;
  entryCount: number;
}

export interface GameBananaJamEntriesPage {
  entries: CarouselCardItem[];
  totalCount: number;
  page: number;
  perPage: number;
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
  _aMetadata?: {
    _nRecordCount?: number;
    _nPerpage?: number;
  };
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
  const response = await fetch(
    "https://gamebanana.com/apiv11/Game/8694/TopSubs",
  );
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

async function fetchPopularJamsFromWeb(
  page: number,
): Promise<GameBananaJamsPage> {
  const params = new URLSearchParams({
    _nPerpage: "50",
    _nPage: String(Math.max(1, page)),
    "_aFilters[Generic_Game]": "8694",
    _sSort: "Generic_MostLiked",
  });
  const response = await fetch(
    `https://gamebanana.com/apiv11/Jam/Index?${params.toString()}`,
  );
  if (!response.ok) throw new Error("Could not load GameBanana jams.");

  const payload = (await response.json()) as GbModIndexResponse;
  const jams = (payload._aRecords ?? []).flatMap((record) => {
    const firstImg = record._aPreviewMedia?._aImages?.[0];
    const base = firstImg?._sBaseUrl ?? "";
    const file =
      firstImg?._sFile530 || firstImg?._sFile220 || firstImg?._sFile || "";
    if (!base || !file) return [];
    return [
      {
        id: String(record._idRow),
        title: record._sName?.trim() || "Untitled",
        author: record._aSubmitter?._sName?.trim() || "Anonymous",
        authorAvatar: record._aSubmitter?._sAvatarUrl || undefined,
        image: `${base}/${file}`,
        url: `https://gamebanana.com/jams/entries/${record._idRow}`,
      },
    ];
  });
  return {
    jams,
    totalCount: payload._aMetadata?._nRecordCount ?? 0,
  };
}

async function fetchJamDetailsFromWeb(
  jamId: number,
): Promise<GameBananaJamDetails> {
  const response = await fetch(
    `https://gamebanana.com/apiv11/Jam/${jamId}/ProfilePage`,
  );
  if (!response.ok) throw new Error("Could not load GameBanana jam details.");
  const payload = (await response.json()) as {
    _sName?: string;
    _sDescription?: string;
    _sText?: string;
    _sState?: string;
    _nEntryCount?: number;
  };
  return {
    title: payload._sName?.trim() || "Untitled Jam",
    description: payload._sText || payload._sDescription || "",
    state: payload._sState,
    entryCount: payload._nEntryCount ?? 0,
  };
}

async function fetchJamEntriesFromWeb(
  jamId: number,
  page: number,
): Promise<GameBananaJamEntriesPage> {
  const response = await fetch(
    `https://gamebanana.com/apiv11/Jam/${jamId}/Entries?_nPage=${Math.max(1, page)}`,
  );
  if (!response.ok) throw new Error("Could not load GameBanana jam entries.");
  const payload = (await response.json()) as GbModIndexResponse;
  const entries = (payload._aRecords ?? []).map((record) => {
    const firstImg = record._aPreviewMedia?._aImages?.[0];
    const base = firstImg?._sBaseUrl ?? "";
    const file =
      firstImg?._sFile530 || firstImg?._sFile220 || firstImg?._sFile || "";
    return {
      id: String(record._idRow),
      title: record._sName?.trim() || "Untitled",
      author: record._aSubmitter?._sName?.trim() || "Anonymous",
      authorAvatar: record._aSubmitter?._sAvatarUrl || undefined,
      image:
        base && file ? `${base}/${file}` : "/src/assets/img/placeholder.jpg",
      url: record._sProfileUrl || "",
    };
  });
  return {
    entries,
    totalCount: payload._aMetadata?._nRecordCount ?? 0,
    page: Math.max(1, page),
    perPage: payload._aMetadata?._nPerpage ?? 15,
  };
}

async function fetchCategoryFromWeb(
  categoryId: number,
  limit = 50,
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

  async getPopularJams(page = 1): Promise<GameBananaJamsPage> {
    if (isTauriRuntime()) {
      try {
        const result = await invoke<{
          jams: FeaturedModDto[];
          totalCount: number;
        }>("get_popular_jams_page", { page });
        return {
          jams: result.jams.map(mapDtoToCardItem),
          totalCount: result.totalCount,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (
          !message.includes("get_popular_jams_page") ||
          !message.includes("not found")
        ) {
          throw error;
        }
      }
    }
    return fetchPopularJamsFromWeb(page);
  },

  async getJamDetails(jamId: string): Promise<GameBananaJamDetails> {
    const numericId = Number(jamId);
    if (!Number.isSafeInteger(numericId) || numericId <= 0) {
      throw new Error("Invalid GameBanana jam ID.");
    }
    if (isTauriRuntime()) {
      try {
        return await invoke<GameBananaJamDetails>(
          "get_gamebanana_jam_details",
          {
            jamId: numericId,
          },
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (
          !message.includes("get_gamebanana_jam_details") ||
          !message.toLowerCase().includes("not found")
        ) {
          throw error;
        }
      }
    }
    return fetchJamDetailsFromWeb(numericId);
  },

  async getJamEntries(
    jamId: string,
    page = 1,
  ): Promise<GameBananaJamEntriesPage> {
    const numericId = Number(jamId);
    if (!Number.isSafeInteger(numericId) || numericId <= 0) {
      throw new Error("Invalid GameBanana jam ID.");
    }
    if (isTauriRuntime()) {
      try {
        return await invoke<GameBananaJamEntriesPage>(
          "get_gamebanana_jam_entries",
          {
            jamId: numericId,
            page,
          },
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (
          !message.includes("get_gamebanana_jam_entries") ||
          !message.toLowerCase().includes("not found")
        ) {
          throw error;
        }
      }
    }
    return fetchJamEntriesFromWeb(numericId, page);
  },

  async getBrowseSections(): Promise<BrowseCategorySection[]> {
    const iconById = new Map(
      GAMEBANANA_BROWSE_CATEGORIES.map((category) => [
        category.id,
        category.icon,
      ]),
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

    const sections = await invoke<CategoryModsSectionDto[]>(
      "get_browse_sections",
    );
    return sections.map((section) => ({
      id: section.id,
      title: section.title,
      icon: iconById.get(section.id),
      items: section.mods.map(mapDtoToCardItem),
    }));
  },

  async getGameMods(
    page: number,
    sort: GameBananaSort,
    categoryId: number | null,
    query: string,
  ): Promise<GameModsPage> {
    if (isTauriRuntime()) {
      try {
        const result = await invoke<{
          mods: FeaturedModDto[];
          totalCount: number;
        }>("get_game_mods", { page, sort, categoryId, query });
        return {
          mods: result.mods.map(mapDtoToCardItem),
          totalCount: result.totalCount,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (
          !message.includes("get_game_mods") ||
          !message.includes("not found")
        ) {
          throw error;
        }
      }
    }

    const params = new URLSearchParams({
      _nPerpage: "50",
      _nPage: String(Math.max(1, page)),
      "_aFilters[Generic_Game]": "8694",
    });
    if (sort === "new") params.set("_sSort", "Generic_Newest");
    if (sort === "updated") params.set("_sSort", "Generic_LatestUpdated");
    if (categoryId !== null) {
      params.set("_aFilters[Generic_Category]", String(categoryId));
    }
    if (query.trim()) {
      params.set("_aFilters[Generic_Name]", `contains,${query.trim()}`);
    }

    const response = await fetch(
      `https://gamebanana.com/apiv11/Mod/Index?${params.toString()}`,
    );
    if (!response.ok) throw new Error("Could not load GameBanana mods.");

    const payload = (await response.json()) as GbModIndexResponse;
    const mods = (payload._aRecords ?? []).flatMap((record) => {
      const firstImg = record._aPreviewMedia?._aImages?.[0];
      const base = firstImg?._sBaseUrl ?? "";
      const file =
        firstImg?._sFile530 || firstImg?._sFile220 || firstImg?._sFile || "";
      if (!base || !file) return [];
      return [
        {
          id: String(record._idRow),
          title: record._sName?.trim() || "Untitled",
          author: record._aSubmitter?._sName?.trim() || "Anonymous",
          authorAvatar: record._aSubmitter?._sAvatarUrl || undefined,
          image: `${base}/${file}`,
          url: record._sProfileUrl || "",
        },
      ];
    });

    return {
      mods,
      totalCount: payload._aMetadata?._nRecordCount ?? 0,
    };
  },
};
