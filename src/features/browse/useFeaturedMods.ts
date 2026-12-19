import { useEffect, useState } from "react";
import placeholderImg from "assets/img/placeholder.jpg";
import { gamebananaService } from "core/native/gamebanana/gamebananaService";
import type { CarouselCardItem } from "core/types/carousel";

const FALLBACK_FEATURED: CarouselCardItem[] = [
  { id: "item-1", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-2", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-3", title: "Title", author: "Anonymous", image: placeholderImg },
];

export function useFeaturedMods(): CarouselCardItem[] {
  const [items, setItems] = useState<CarouselCardItem[]>(FALLBACK_FEATURED);

  useEffect(() => {
    let active = true;

    gamebananaService
      .getFeaturedMods()
      .then((mods) => {
        if (active && mods.length > 0) {
          setItems(mods);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  return items;
}
