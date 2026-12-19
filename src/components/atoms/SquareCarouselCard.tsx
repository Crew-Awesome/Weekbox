import type { CarouselCardItem } from "core/types/carousel";

interface SquareCarouselCardProps {
  item: CarouselCardItem;
  offset: -2 | -1 | 0 | 1 | 2;
  isMobile?: boolean;
  onSelect?: () => void;
}

function getOffsetClass(offset: -2 | -1 | 0 | 1 | 2, isMobile: boolean): string {
  if (isMobile) {
    const mobileClasses: Record<-2 | -1 | 0 | 1 | 2, string> = {
      [-2]: "left-[-6%] z-0 w-[12%] h-[82%] opacity-0 pointer-events-none",
      [-1]: "left-[6%] z-10 w-[12%] h-[82%] opacity-75 hover:opacity-100",
      [0]: "left-1/2 z-20 w-[76%] h-full opacity-100",
      [1]: "left-[94%] z-10 w-[12%] h-[82%] opacity-75 hover:opacity-100",
      [2]: "left-[106%] z-0 w-[12%] h-[82%] opacity-0 pointer-events-none",
    };
    return mobileClasses[offset];
  }

  const desktopClasses: Record<-2 | -1 | 0 | 1 | 2, string> = {
    [-2]: "left-[-9%] z-0 w-[18%] h-[82%] opacity-0 pointer-events-none",
    [-1]: "left-[calc(50%_-_min(32%,30.22rem)_-_min(9%,11.5rem))] z-10 w-[min(18%,23rem)] h-[82%] opacity-75 hover:opacity-100",
    [0]: "left-1/2 z-20 w-[min(64%,60.44rem)] aspect-video opacity-100",
    [1]: "left-[calc(50%_+_min(32%,30.22rem)_+_min(9%,11.5rem))] z-10 w-[min(18%,23rem)] h-[82%] opacity-75 hover:opacity-100",
    [2]: "left-[109%] z-0 w-[18%] h-[82%] opacity-0 pointer-events-none",
  };
  return desktopClasses[offset];
}

export function SquareCarouselCard({
  item,
  offset,
  isMobile = false,
  onSelect,
}: SquareCarouselCardProps) {
  const focused = offset === 0;

  return (
    <button
      type="button"
      onClick={onSelect}
      tabIndex={Math.abs(offset) <= 1 ? 0 : -1}
      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[0.5rem] border-0 p-0 bg-transparent outline-none focus:outline-none focus-visible:outline-none cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${getOffsetClass(
        offset,
        isMobile,
      )}`}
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
      {focused && (
        <>
          {item.period && (
            <span className="absolute top-[clamp(0.75rem,2vw,1.25rem)] right-[clamp(0.75rem,2vw,1.25rem)] px-[0.625rem] py-[0.25rem] rounded-none bg-[var(--wb-bg-surface)]/90 uppercase text-[0.75rem] leading-none font-normal tracking-[0.05em] text-[var(--wb-text-topbar)] pointer-events-none">
              <span className="inline-block translate-y-[0.0625rem]">
                {item.period}
              </span>
            </span>
          )}
          <div className="absolute bottom-[clamp(0.75rem,2vw,1.5rem)] left-[clamp(1rem,2.2vw,1.75rem)] right-[clamp(1rem,2.2vw,1.75rem)] flex flex-col items-start gap-0 text-left pointer-events-none">
            <span className="inline-block max-w-full px-[0.875rem] py-[0.375rem] rounded-none bg-[var(--wb-bg-surface)]/90 uppercase text-[clamp(1.25rem,3vw,2.25rem)] leading-[1.1] font-normal tracking-[0.04em] text-[var(--wb-text-topbar)] truncate">
              {item.title}
            </span>
            {item.author && (
              <div className="inline-flex items-center max-w-full gap-[0.5rem] px-[0.5rem] py-[0.1875rem] rounded-none bg-[var(--wb-bg-surface)]/90 text-[var(--wb-text-dropdown)]">
                {item.authorAvatar ? (
                  <img
                    src={item.authorAvatar}
                    alt=""
                    draggable={false}
                    aria-hidden="true"
                    className="block flex-none w-[clamp(1rem,1.8vw,1.375rem)] h-[clamp(1rem,1.8vw,1.375rem)] rounded-full object-cover pointer-events-none"
                  />
                ) : (
                  <svg
                    className="block flex-none w-[clamp(1rem,1.8vw,1.375rem)] h-[clamp(1rem,1.8vw,1.375rem)] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6px]"
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                  >
                    <circle cx="8" cy="5.5" r="2.75" />
                    <path d="M3 13.5c0-2.5 2.2-4 5-4s5 1.5 5 4" />
                  </svg>
                )}
                <span className="text-[clamp(0.9375rem,1.6vw,1.25rem)] leading-none font-normal truncate translate-y-[0.125rem]">
                  {item.author}
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </button>
  );
}
