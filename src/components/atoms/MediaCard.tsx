import type { CarouselCardItem } from "core/types/carousel";

interface MediaCardProps {
  item: CarouselCardItem;
  widthPx?: number;
  layout?: "row" | "grid";
  onSelect?: (item: CarouselCardItem) => void;
}

export function MediaCard({
  item,
  widthPx,
  layout = "row",
  onSelect,
}: MediaCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect?.(item)}
      style={layout === "row" && widthPx ? { width: `${widthPx}px` } : undefined}
      className={`group relative aspect-video overflow-hidden border-0 p-0 rounded-[0.5rem] bg-transparent cursor-pointer ${
        layout === "grid"
          ? "w-full min-w-0"
          : "flex-none w-[clamp(14rem,62vw,20rem)] sm:w-[clamp(15rem,28vw,21rem)]"
      }`}
    >
      {item.image && (
        <img
          src={item.image}
          alt=""
          draggable={false}
          aria-hidden="true"
          className="block w-full h-full object-cover pointer-events-none"
        />
      )}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-[var(--wb-bg-titlebar)]/90 via-[var(--wb-bg-titlebar)]/45 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200"
        aria-hidden="true"
      />
      <div className="absolute z-10 bottom-[0.625rem] left-[0.875rem] right-[0.875rem] flex flex-col gap-[0.25rem] text-left pointer-events-none">
        <span className="wb-media-card-title uppercase text-[clamp(1rem,1.8vw,1.375rem)] leading-[1.1] font-normal tracking-[0.04em] text-[var(--wb-text-topbar)] [-webkit-text-stroke:0.099rem_#000000] [paint-order:stroke_fill] truncate">
          {item.title}
        </span>
        {item.author && (
          <div className="wb-media-card-author flex items-center gap-[0.375rem] text-[var(--wb-text-dropdown)]">
            <svg
              className="block flex-none w-[0.9375rem] h-[0.9375rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6px]"
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <circle cx="8" cy="5.5" r="2.75" />
              <path d="M3 13.5c0-2.5 2.2-4 5-4s5 1.5 5 4" />
            </svg>
            <span className="text-[0.875rem] leading-none font-normal truncate translate-y-[0.09375rem]">
              {item.author}
            </span>
          </div>
        )}
      </div>
    </button>
  );
}
