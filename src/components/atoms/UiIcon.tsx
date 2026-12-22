import back from "assets/icons/ui/back.webp";
import browse from "assets/icons/ui/browse.webp";
import close from "assets/icons/ui/close.webp";
import collections from "assets/icons/ui/collections.webp";
import community from "assets/icons/ui/community.webp";
import discovery from "assets/icons/ui/discovery.webp";
import downloads from "assets/icons/ui/downloads.webp";
import engines from "assets/icons/ui/engines.webp";
import events from "assets/icons/ui/events.webp";
import favorites from "assets/icons/ui/favorites.webp";
import folder from "assets/icons/ui/folder.webp";
import maximize from "assets/icons/ui/maximize.webp";
import minimize from "assets/icons/ui/minimize.webp";
import mods from "assets/icons/ui/mods.webp";
import news from "assets/icons/ui/news.webp";
import noEntry from "assets/icons/ui/no-entry.webp";
import refresh from "assets/icons/ui/refresh.webp";

const icons = {
  back,
  browse,
  close,
  collections,
  community,
  discovery,
  downloads,
  engines,
  events,
  favorites,
  folder,
  maximize,
  minimize,
  mods,
  news,
  noEntry,
  refresh,
};

export type UiIconName = keyof typeof icons;

export function UiIcon({
  name,
  className,
  flipHorizontal = false,
}: {
  name: UiIconName;
  className: string;
  flipHorizontal?: boolean;
}) {
  const source = icons[name];

  return (
    <span
      aria-hidden="true"
      className={`inline-block flex-none bg-current ${className}`}
      style={{
        maskImage: `url(${source})`,
        maskPosition: "center",
        maskRepeat: "no-repeat",
        maskSize: "contain",
        WebkitMaskImage: `url(${source})`,
        WebkitMaskPosition: "center",
        WebkitMaskRepeat: "no-repeat",
        WebkitMaskSize: "contain",
        transform: flipHorizontal ? "scaleX(-1)" : undefined,
      }}
    />
  );
}
