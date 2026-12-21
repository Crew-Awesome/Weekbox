import { useEffect, useMemo, useState } from "react";
import {
  getGameBananaModProfile,
  type GameBananaModProfile,
} from "core/native/gamebanana/modProfile";
import { FilePicker } from "features/browse/mod-details/FilePicker";
import { FormattedDescription } from "features/browse/mod-details/FormattedDescription";
import { ModDetailsSidebar } from "features/browse/mod-details/ModDetailsSidebar";
import { ModMediaGallery } from "features/browse/mod-details/ModMediaGallery";
import {
  inferEngineFamilyId,
  type GalleryItem,
} from "features/browse/mod-details/modDetailsUtils";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";

interface ModDetailsViewProps {
  modId: number;
  onSelectMod: (modId: number) => void;
}

export function ModDetailsView({ modId, onSelectMod }: ModDetailsViewProps) {
  const [profile, setProfile] = useState<GameBananaModProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filePickerOpen, setFilePickerOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setProfile(null);
    setError(null);
    setFilePickerOpen(false);
    void getGameBananaModProfile(modId)
      .then((result) => {
        if (!cancelled) setProfile(result);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [modId]);

  const gallery = useMemo<GalleryItem[]>(
    () =>
      profile
        ? [
            ...profile.videos.map((item) => ({
              kind: "video" as const,
              ...item,
            })),
            ...profile.images.map((item) => ({
              kind: "image" as const,
              ...item,
            })),
          ]
        : [],
    [profile],
  );

  return (
    <section
      className="flex min-h-0 w-full flex-1 flex-col"
      aria-label="Mod details"
    >
      <CustomScrollArea>
        <div className="mx-auto flex w-full max-w-[80rem] flex-col px-[clamp(1rem,2.5vw,1.75rem)] pb-[2rem] pt-[clamp(1rem,2.5vw,1.75rem)]">
          {error ? (
            <div className="py-[3rem] text-center">
              <h1 className="text-[1.5rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
                Could not load mod
              </h1>
              <p className="mt-[0.75rem] text-[0.875rem] text-[var(--wb-text-muted)]">
                {error}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-[1rem] rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-topbar)] hover:text-[var(--wb-accent)]"
              >
                Try again
              </button>
            </div>
          ) : !profile ? (
            <p
              className="py-[3rem] text-center text-[0.9375rem] text-[var(--wb-text-muted)]"
              role="status"
            >
              Loading mod details…
            </p>
          ) : (
            <>
              <header className="mb-[1.25rem]">
                <h1 className="text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.12] uppercase tracking-[0.035em] text-[var(--wb-text-topbar)]">
                  {profile.name}
                </h1>
              </header>

              <div className="grid grid-cols-1 items-start gap-[1.5rem] lg:grid-cols-[minmax(0,7fr)_minmax(17rem,3fr)]">
                <div className="min-w-0">
                  <ModMediaGallery
                    modId={modId}
                    modName={profile.name}
                    gallery={gallery}
                  />
                  <div className="mt-[1.5rem]">
                    <FormattedDescription
                      html={profile.description}
                      onSelectMod={onSelectMod}
                    />
                  </div>
                </div>

                <ModDetailsSidebar
                  profile={profile}
                  onOpenFilePicker={() => setFilePickerOpen(true)}
                />
              </div>
            </>
          )}
        </div>
      </CustomScrollArea>

      {filePickerOpen && profile && (
        <FilePicker
          files={profile.files}
          sources={profile.alternateFileSources}
          modName={profile.name}
          artwork={profile.cover}
          modMetadata={{
            version: profile.version,
            source: "gamebanana",
            gamebananaId: String(profile.id),
            gamebananaType: "Mod",
            sourceUrl: `https://gamebanana.com/mods/${profile.id}`,
            creator: profile.author,
            creatorAvatar: profile.authorAvatar,
            engineFamilyId: inferEngineFamilyId(profile.category),
            engineFamilyName: profile.category,
          }}
          onClose={() => setFilePickerOpen(false)}
        />
      )}
    </section>
  );
}
