import { useCategorySections } from "features/browse/useCategorySections";
import { useIsMobile } from "features/display/useIsMobile";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";
import { MediaCard } from "components/atoms/MediaCard";
import { SearchBar } from "components/molecules/SearchBar";

interface BrowseAllViewProps {
  query: string;
  onQueryChange: (query: string) => void;
}

export function BrowseAllView({ query, onQueryChange }: BrowseAllViewProps) {
  const isMobile = useIsMobile();
  const sections = useCategorySections();
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredSections = sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) =>
        item.title.toLocaleLowerCase().includes(normalizedQuery),
      ),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <section className="flex min-h-0 w-full flex-1" aria-label="Browse all mods">
      <CustomScrollArea>
        <div className="mx-auto flex min-h-full w-full max-w-[100rem] flex-col items-center gap-[1.5rem] p-[clamp(1rem,2.5vw,1.75rem)] text-center">
          <header className="flex w-full flex-col items-center gap-[1rem]">
            <h1 className="text-[1.375rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
              Browse
            </h1>
            {!isMobile && (
              <SearchBar
                value={query}
                placeholder="Search mods..."
                onChange={onQueryChange}
              />
            )}
          </header>

          {filteredSections.length > 0 ? (
            filteredSections.map((section) => (
              <section
                key={section.id}
                className="flex w-full flex-col items-center gap-[0.75rem]"
                aria-label={section.title}
              >
                <header className="flex w-full items-center justify-center gap-[0.625rem]">
                  {section.icon && (
                    <img
                      src={section.icon}
                      alt=""
                      aria-hidden="true"
                      className="h-6 w-6 object-contain"
                    />
                  )}
                  <h2 className="text-[1rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
                    {section.title}
                  </h2>
                </header>
                <div className="mx-auto grid w-full grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {section.items.map((item) => (
                    <MediaCard
                      key={`${section.id}-${item.id}`}
                      item={item}
                      layout="grid"
                      onSelect={(selected) => {
                        if (selected.url) {
                          window.open(
                            selected.url,
                            "_blank",
                            "noopener,noreferrer",
                          );
                        }
                      }}
                    />
                  ))}
                </div>
              </section>
            ))
          ) : (
            <p className="py-[2rem] text-[0.9375rem] text-[var(--wb-text-muted)]">
              No mods found.
            </p>
          )}
        </div>
      </CustomScrollArea>
    </section>
  );
}
