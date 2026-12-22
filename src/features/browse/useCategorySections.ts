import { useEffect, useState } from "react";
import placeholderImg from "assets/img/placeholder.webp";
import { GAMEBANANA_BROWSE_CATEGORIES } from "core/constants/gamebananaCategories";
import {
  gamebananaService,
  type BrowseCategorySection,
} from "core/native/gamebanana/gamebananaService";
import type { CarouselCardItem } from "core/types/carousel";

const FALLBACK_ITEMS: CarouselCardItem[] = [
  { id: "item-1", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-2", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-3", title: "Title", author: "Anonymous", image: placeholderImg },
];

function shuffleArray<T>(list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createInitialSections(): BrowseCategorySection[] {
  return shuffleArray(GAMEBANANA_BROWSE_CATEGORIES).map((category) => ({
    id: category.id,
    title: category.title,
    icon: category.icon,
    items: FALLBACK_ITEMS,
  }));
}

function shuffleItems<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function useCategorySections(): BrowseCategorySection[] {
  const [sections, setSections] = useState<BrowseCategorySection[]>(
    createInitialSections,
  );

  useEffect(() => {
    let active = true;

    gamebananaService
      .getBrowseSections()
      .then((loaded) => {
        if (!active || loaded.length === 0) return;
        const byId = new Map(loaded.map((section) => [section.id, section]));
        setSections((prev) =>
          prev.map((current) => {
            const next = byId.get(current.id);
            if (!next) return current;
            return {
              ...current,
              items:
                next.items.length > 0
                  ? shuffleItems(next.items)
                  : FALLBACK_ITEMS,
            };
          }),
        );
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  return sections;
}
