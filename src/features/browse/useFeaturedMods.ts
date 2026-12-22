import { useEffect, useState } from "react";
import placeholderImg from "assets/img/placeholder.webp";
import { gamebananaService } from "core/native/gamebanana/gamebananaService";
import type { CarouselCardItem } from "core/types/carousel";

const FALLBACK_FEATURED: CarouselCardItem[] = [
  { id: "item-1", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-2", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-3", title: "Title", author: "Anonymous", image: placeholderImg },
];

function shuffleItems<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function useFeaturedMods(): CarouselCardItem[] {
  const [items, setItems] = useState<CarouselCardItem[]>(() =>
    shuffleItems(FALLBACK_FEATURED),
  );

  useEffect(() => {
    let active = true;

    gamebananaService
      .getFeaturedMods()
      .then((mods) => {
        if (active && mods.length > 0) {
          setItems(shuffleItems(mods));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  return items;
}
