import type { CarouselCardItem } from "core/types/carousel";
import { useCategorySections } from "features/browse/useCategorySections";
import { useFeaturedMods } from "features/browse/useFeaturedMods";
import { useIsMobile } from "features/display/useIsMobile";
import { useBrowseSeasonalBackground } from "features/theme/useSeasonalBackground";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";
import { CardSectionRow } from "components/organisms/CardSectionRow";
import { SquareCarousel } from "components/organisms/SquareCarousel";

interface DiscoveryViewProps {
  onNavigateBrowse: (categoryId?: number) => void;
  onSelectMod: (modId: number) => void;
}

export function DiscoveryView({
  onNavigateBrowse,
  onSelectMod,
}: DiscoveryViewProps) {
  const isMobile = useIsMobile();
  const seasonal = useBrowseSeasonalBackground();
  const featuredItems = useFeaturedMods();
  const sections = useCategorySections();

  const openModDetails = (item: CarouselCardItem) =>
    onSelectMod(Number(item.id));

  return (
    <section
      style={
        seasonal ? { backgroundColor: seasonal.backgroundColor } : undefined
      }
      className="relative flex flex-1 w-full min-h-0"
      aria-label="Discovery"
    >
      {seasonal && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{ backgroundColor: "var(--wb-bg-stage)", opacity: 0.65 }}
        />
      )}
      <CustomScrollArea viewportClassName="relative">
        <div
          className={`relative flex min-h-full w-full flex-col items-center gap-[1.25rem] p-[clamp(1rem,2.5vw,1.75rem)] ${
            isMobile ? "px-[1rem] text-center" : "pr-[2.5rem]"
          }`}
        >
          {seasonal && (
            <img
              src={seasonal.image}
              alt=""
              draggable={false}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 right-0 z-0 block h-auto w-full select-none"
            />
          )}

          <div className="relative z-10 flex w-full flex-col items-center gap-[1.5rem]">
            <SquareCarousel items={featuredItems} onSelect={openModDetails} />

            {sections.map((section) => (
              <CardSectionRow
                key={section.id}
                title={section.title}
                icon={section.icon}
                items={section.items}
                onSelect={openModDetails}
                onViewAll={() => onNavigateBrowse(section.id)}
              />
            ))}
            <div className="mt-[0.5rem] flex w-full flex-col items-center gap-[0.625rem] pt-[0.5rem] pb-[3rem] text-center">
              <h2 className="text-[1.125rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
                Looking for more?
              </h2>
              <button
                type="button"
                className="mt-[0.25rem] rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-text-topbar)] transition-colors hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)]"
                onClick={() => onNavigateBrowse()}
              >
                Go to Browse
              </button>
            </div>
          </div>
        </div>
      </CustomScrollArea>
    </section>
  );
}
