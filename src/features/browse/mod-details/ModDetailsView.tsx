import { useEffect, useMemo, useState } from "react";
import {
  getGameBananaModProfile,
  type GameBananaModProfile,
} from "core/native/gamebanana/modProfile";
import {
  getLibraryMods,
  launchLibraryMod,
  listenForLibraryChanges,
  type LibraryMod,
} from "core/native/library/libraryService";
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
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [installedMod, setInstalledMod] = useState<LibraryMod | null>(null);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "credits">("overview");

  useEffect(() => {
    let cancelled = false;
    const syncInstalledMod = () => {
      void getLibraryMods()
        .then((mods) => {
          if (cancelled) return;
          const match =
            mods.find(
              (mod) => mod.gamebananaId === String(modId) && !mod.missing,
            ) ?? null;
          setInstalledMod(match);
        })
        .catch(() => {
          if (!cancelled) setInstalledMod(null);
        });
    };

    syncInstalledMod();
    let unlisten: (() => void) | undefined;
    void listenForLibraryChanges(syncInstalledMod).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [modId]);

  useEffect(() => {
    let cancelled = false;
    setProfile(null);
    setError(null);
    setLaunchError(null);
    setFilePickerOpen(false);
    setActiveTab("overview");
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
                    <div
                      className="mb-[0.875rem] flex h-[2.75rem] items-stretch gap-[1.25rem]"
                      role="tablist"
                      aria-label="Mod details sections"
                    >
                      {(["overview", "credits"] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={activeTab === tab}
                          onClick={() => setActiveTab(tab)}
                          className={`border-0 border-b-2 bg-transparent px-[0.25rem] text-[0.8125rem] uppercase tracking-[0.05em] transition-colors ${activeTab === tab ? "border-[var(--wb-accent)] text-[var(--wb-accent)]" : "border-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"}`}
                        >
                          {tab}
                        </button>
                      ))}
                    </div>

                    {activeTab === "overview" ? (
                      <>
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
                      </>
                    ) : profile.credits.length ? (
                      <div>
                        {profile.credits.map((group, index) => (
                          <section
                            key={`${group.group}-${index}`}
                            className="mb-[1.5rem] last:mb-0"
                          >
                            <h2 className="mb-[0.75rem] text-[0.75rem] uppercase tracking-[0.05em] text-[var(--wb-accent)]">
                              {group.group}
                            </h2>
                            <div className="grid grid-cols-1 gap-[0.75rem] sm:grid-cols-2 lg:grid-cols-3">
                              {group.members.map((member, memberIndex) => (
                                <div
                                  key={`${member.name}-${memberIndex}`}
                                  className="flex min-w-0 items-start gap-[0.625rem]"
                                >
                                  {member.avatarUrl ? (
                                    <img
                                      src={member.avatarUrl}
                                      alt=""
                                      loading="lazy"
                                      className="h-[40px] w-[40px] flex-none rounded-[0.25rem] object-cover"
                                    />
                                  ) : (
                                    <span className="grid h-[40px] w-[40px] flex-none place-items-center rounded-[0.25rem] bg-[var(--wb-bg-control)] text-[0.75rem] text-[var(--wb-text-muted)]">
                                      {member.name.slice(0, 1).toUpperCase()}
                                    </span>
                                  )}
                                  <div className="min-w-0 pt-[0.125rem]">
                                    {member.profileUrl ? (
                                      <a
                                        href={member.profileUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="block truncate text-[0.875rem] text-[var(--wb-text-topbar)] underline-offset-2 hover:text-[var(--wb-accent)] hover:underline"
                                      >
                                        {member.name}
                                      </a>
                                    ) : (
                                      <span className="block truncate text-[0.875rem] text-[var(--wb-text-topbar)]">
                                        {member.name}
                                      </span>
                                    )}
                                    {member.contribution && (
                                      <p className="mt-[0.125rem] text-[0.75rem] leading-[1.4] text-[var(--wb-text-muted)]">
                                        {member.contribution}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </section>
                        ))}
                      </div>
                    ) : (
                      <p className="py-[1rem] text-[0.875rem] text-[var(--wb-text-muted)]">
                        No credits were provided.
                      </p>
                    )}
                  </div>

                <ModDetailsSidebar
                  profile={profile}
                  installedMod={installedMod}
                  launchError={launchError}
                  onOpenFilePicker={() => setFilePickerOpen(true)}
                  onPlayMod={() => {
                    if (!installedMod) return;
                    setLaunchError(null);
                    void launchLibraryMod(installedMod.id).catch(
                      (reason: unknown) => {
                        setLaunchError(
                          reason instanceof Error
                            ? reason.message
                            : String(reason),
                        );
                      },
                    );
                  }}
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
            gamebananaCategoryId: profile.categoryId,
          }}
          onClose={() => setFilePickerOpen(false)}
        />
      )}
    </section>
  );
}
