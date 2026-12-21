import { useEffect, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";
import { gamebananaService } from "core/native/gamebanana/gamebananaService";

const FALLBACK_JAMS: CarouselCardItem[] = [
  {
    id: "251",
    title: "Funkin' Fanon Mod Jam",
    image:
      "https://images.gamebanana.com/img/ss/jams/sgi_sd_image_6b1dc30826557.webp",
    url: "https://gamebanana.com/jams/entries/251",
  },
  {
    id: "239",
    title: "Codename Mod Jam: Horror Bait 'n Switch",
    image:
      "https://images.gamebanana.com/img/ss/jams/sgi_sd_image_6ab7aa521ca7e.webp",
    url: "https://gamebanana.com/jams/entries/239",
  },
];

export function usePopularJams(): {
  items: CarouselCardItem[];
  loading: boolean;
  error: boolean;
} {
  const [items, setItems] = useState<CarouselCardItem[]>(FALLBACK_JAMS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const loadJams = async () => {
      setLoading(true);
      setError(false);
      try {
        const firstPage = await gamebananaService.getPopularJams(1);
        if (!active) return;
        if (firstPage.jams.length > 0) setItems(firstPage.jams);

        const pageCount = Math.ceil(firstPage.totalCount / 50);
        if (pageCount <= 1) return;

        const remainingPages = await Promise.all(
          Array.from({ length: pageCount - 1 }, (_, index) =>
            gamebananaService.getPopularJams(index + 2),
          ),
        );
        if (!active) return;

        const seen = new Set(firstPage.jams.map(({ id }) => id));
        const allJams = [
          ...firstPage.jams,
          ...remainingPages.flatMap(({ jams }) =>
            jams.filter((jam) => {
              if (seen.has(jam.id)) return false;
              seen.add(jam.id);
              return true;
            }),
          ),
        ];
        setItems(allJams);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadJams();

    return () => {
      active = false;
    };
  }, []);

  return { items, loading, error };
}
