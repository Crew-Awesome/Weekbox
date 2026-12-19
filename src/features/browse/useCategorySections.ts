import { useEffect, useState } from "react";
import placeholderImg from "assets/img/placeholder.jpg";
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

const INITIAL_SECTIONS: BrowseCategorySection[] =
  GAMEBANANA_BROWSE_CATEGORIES.map((category) => ({
    id: category.id,
    title: category.title,
    items: FALLBACK_ITEMS,
  }));

export function useCategorySections(): BrowseCategorySection[] {
  const [sections, setSections] =
    useState<BrowseCategorySection[]>(INITIAL_SECTIONS);

  useEffect(() => {
    let active = true;

    gamebananaService
      .getBrowseSections()
      .then((loaded) => {
        if (!active || loaded.length === 0) return;
        setSections(
          loaded.map((section) => ({
            ...section,
            items: section.items.length > 0 ? section.items : FALLBACK_ITEMS,
          })),
        );
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  return sections;
}
