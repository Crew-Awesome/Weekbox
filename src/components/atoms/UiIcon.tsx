import back from "assets/icons/ui/back.png";
import browse from "assets/icons/ui/browse.png";
import close from "assets/icons/ui/close.png";
import collections from "assets/icons/ui/collections.png";
import community from "assets/icons/ui/community.png";
import discovery from "assets/icons/ui/discovery.png";
import downloads from "assets/icons/ui/downloads.png";
import engines from "assets/icons/ui/engines.png";
import events from "assets/icons/ui/events.png";
import favorites from "assets/icons/ui/favorites.png";
import folder from "assets/icons/ui/folder.png";
import maximize from "assets/icons/ui/maximize.png";
import minimize from "assets/icons/ui/minimize.png";
import mods from "assets/icons/ui/mods.png";
import news from "assets/icons/ui/news.png";
import noEntry from "assets/icons/ui/no-entry.png";
import refresh from "assets/icons/ui/refresh.png";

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
