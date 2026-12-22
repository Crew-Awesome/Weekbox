import { useEffect, useMemo, useState } from "react";
import { enqueueDownload } from "core/native/downloads/downloadService";
import {
  getEngineReleases,
  type EngineAsset,
  type EngineFamily,
  type EngineRelease,
} from "core/native/engines/engineService";
import type { GameBananaModFile } from "core/native/gamebanana/modProfile";
import { FilePicker } from "features/browse/mod-details/FilePicker";
import { engineBanner } from "features/library/engines/engineBanners";
import { engineIcon } from "features/library/engines/engineIcons";
import {
  EngineIcon,
  buttonClass,
  dateLabel,
  formatSize,
} from "features/library/engines/engineUi";
import { MarkdownText } from "components/atoms/MarkdownText";

function sortReleasesByDate(releases: Iterable<EngineRelease>): EngineRelease[] {
  return [...releases].sort(
    (a, b) =>
      (Date.parse(b.releasedAt ?? "") || 0) -
      (Date.parse(a.releasedAt ?? "") || 0),
  );
}

interface AddEngineDialogProps {
  families: EngineFamily[];
  onClose: () => void;
  onInstalled: () => void;
  onImportCustom: () => void;
}

export function AddEngineDialog({
  families,
  onClose,
  onInstalled,
  onImportCustom,
}: AddEngineDialogProps) {
  const [family, setFamily] = useState<EngineFamily | undefined>(families[0]);
  const [releases, setReleases] = useState<EngineRelease[]>([]);
  const [pages, setPages] = useState<Record<string, number>>({});
  const [channelMore, setChannelMore] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<EngineRelease | null>(null);
  const [asset, setAsset] = useState<EngineAsset | null>(null);
  const [assetPickerOpen, setAssetPickerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    if (!family && families[0]) setFamily(families[0]);
  }, [families, family]);

  useEffect(() => {
    if (!family) {
      setLoading(false);
      setReleases([]);
      return;
    }
    let live = true;
    setLoading(true);
    setError(null);
    setReleases([]);
    setPages({});
    setChannelMore({});
    setSelected(null);
    setAsset(null);
    void Promise.all(
      family.channels.map(
        async (channel) =>
          [channel, await getEngineReleases(family.id, 1, channel)] as const,
      ),
    )
      .then((results) => {
        if (!live) return;
        const unique = new Map<string, EngineRelease>();
        const nextPages: Record<string, number> = {};
        const nextMore: Record<string, boolean> = {};
        for (const [channel, result] of results) {
          for (const release of result.items) unique.set(release.id, release);
          nextPages[channel] = 1;
          nextMore[channel] = result.hasMore;
        }
        setPages(nextPages);
        setChannelMore(nextMore);
        setReleases(sortReleasesByDate(unique.values()));
      })
      .catch((reason: unknown) => {
        if (live)
          setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [family]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return releases;
    return releases.filter((release) =>
      `${release.version} ${release.title}`.toLowerCase().includes(query),
    );
  }, [releases, search]);

  const hasMore = useMemo(
    () => Object.values(channelMore).some(Boolean),
    [channelMore],
  );

  const loadMore = async () => {
    if (!family) return;
    setMoreLoading(true);
    setError(null);
    try {
      const channels = family.channels.filter(
        (channel) => channelMore[channel],
      );
      const results = await Promise.all(
        channels.map(async (channel) => {
          const page = (pages[channel] ?? 1) + 1;
          return [
            channel,
            page,
            await getEngineReleases(family.id, page, channel),
          ] as const;
        }),
      );
      setReleases((current) => {
        const unique = new Map(current.map((release) => [release.id, release]));
        for (const [, , result] of results)
          for (const release of result.items) unique.set(release.id, release);
        return sortReleasesByDate(unique.values());
      });
      setPages((current) => ({
        ...current,
        ...Object.fromEntries(results.map(([channel, page]) => [channel, page])),
      }));
      setChannelMore((current) => ({
        ...current,
        ...Object.fromEntries(
          results.map(([channel, , result]) => [channel, result.hasMore]),
        ),
      }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setMoreLoading(false);
    }
  };

  const queueInstall = async (chosen: EngineAsset) => {
    if (!selected || !family) return;
    setWorking(true);
    setError(null);
    try {
      await enqueueDownload({
        kind: "engine",
        name: `${family.name} ${selected.version}`,
        url: chosen.url,
        artwork: engineBanner(family.id),
        fileName: chosen.name,
        expectedSize: chosen.size || undefined,
        expectedSizeIsEstimate: chosen.sizeIsEstimate,
        engine: {
          familyId: family.id,
          familyName: family.name,
          instanceName: family.name,
          version: selected.version,
          icon: family.icon,
          releaseNotesUrl: selected.notesUrl,
          itchGameUrl: chosen.itchGameUrl,
          itchUploadId: chosen.itchUploadId,
        },
      });
      onInstalled();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(false);
    }
  };

  return (
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-[1rem]"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-engine-title"
        className="flex h-[min(46rem,90vh)] w-full max-w-[64rem] flex-col overflow-hidden rounded-[0.75rem] bg-[var(--wb-bg-app)] text-[var(--wb-text-primary)]"
      >
        <header className="flex items-center gap-[1rem] px-[1rem] py-[0.875rem]">
          <h2
            id="add-engine-title"
            className="font-[var(--wb-font-primary)] text-[1.15rem] uppercase"
          >
            Add engine
          </h2>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-[13rem_minmax(0,1fr)]">
          <aside
            className="wb-mobile-hide-y-scrollbar flex min-h-0 flex-row gap-[0.25rem] overflow-x-auto bg-[var(--wb-bg-surface)] p-[0.5rem] sm:flex-col sm:overflow-y-auto"
            aria-label="Engine families"
          >
            {families.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => {
                  if (item.id === "custom") {
                    onImportCustom();
                    return;
                  }
                  setFamily(item);
                }}
                className={`flex min-w-[9rem] items-center gap-[0.625rem] rounded-[0.375rem] px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] transition-colors sm:min-w-0 ${family?.id === item.id ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-primary)] hover:bg-[var(--wb-bg-surface-hover)]"}`}
              >
                <EngineIcon
                  src={engineIcon(item.id)}
                  name={item.name}
                  size="h-7 w-7"
                />
                <span className="truncate">{item.name}</span>
              </button>
            ))}
          </aside>
          {!family ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-[0.75rem] p-[1.5rem] text-center">
              <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                No engine families are available in web mode.
              </p>
              <button
                type="button"
                onClick={onClose}
                className={buttonClass(true)}
              >
                Close
              </button>
            </div>
          ) : (
            <div className="flex min-h-0 flex-col gap-[0.75rem] overflow-hidden p-[clamp(0.75rem,2vw,1.25rem)]">
              <div className="flex items-center gap-[0.75rem]">
                <EngineIcon
                  src={engineIcon(family.id)}
                  name={family.name}
                  size="h-11 w-11"
                />
                <div className="min-w-0">
                  <h3 className="font-[var(--wb-font-primary)] text-[1.125rem] uppercase">
                    {family.name}
                  </h3>
                </div>
              </div>
              {selected ? (
                <div className="flex min-h-0 flex-1 flex-col gap-[0.75rem]">
                  <div className="flex items-center gap-[0.625rem]">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(null);
                        setAsset(null);
                      }}
                      className="inline-flex h-[2.25rem] flex-none items-center gap-[0.375rem] rounded-[0.375rem] border-0 bg-[var(--wb-bg-surface)] px-[0.75rem] text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-accent)]"
                    >
                      <svg
                        viewBox="0 0 14 14"
                        className="h-[0.75rem] w-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]"
                        aria-hidden="true"
                      >
                        <path d="M9 2.5 4.5 7 9 11.5" />
                      </svg>
                      Back
                    </button>
                    <div className="flex h-[2.25rem] min-w-0 flex-1 items-center rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.75rem]">
                      <p className="truncate text-[0.75rem] text-[var(--wb-text-muted)]">
                        {asset
                          ? `${asset.name} · ${asset.sizeIsEstimate ? "about " : ""}${formatSize(asset.size)}${asset.sizeIsEstimate ? " estimated" : ""}`
                          : selected.assets.length > 1
                            ? "Choose an installation file when you install this release."
                            : "No installation file available."}
                      </p>
                    </div>
                    {selected.installed && (
                      <span className="flex-none text-[0.75rem] text-[var(--wb-accent)]">
                        Installed
                      </span>
                    )}
                  </div>
                  {error && (
                    <p
                      role="alert"
                      className="text-[0.75rem] text-[var(--wb-danger)]"
                    >
                      {error}
                    </p>
                  )}
                  <div className="wb-mobile-hide-y-scrollbar flex min-h-0 flex-1 flex-col gap-[0.625rem] overflow-y-auto rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.875rem] py-[0.75rem]">
                    <div>
                      <h4 className="text-[1rem] text-[var(--wb-text-primary)]">
                        {selected.version}
                      </h4>
                      <p className="mt-[0.125rem] text-[0.75rem] text-[var(--wb-text-muted)]">
                        {dateLabel(selected.releasedAt)} ·{" "}
                        {selected.releaseType}
                      </p>
                    </div>
                    <div className="border-t border-[var(--wb-border-subtle)] pt-[0.625rem]">
                      <p className="text-[0.7rem] uppercase tracking-[0.05em] text-[var(--wb-text-muted)]">
                        Release notes
                      </p>
                      {selected.notes?.trim() ? (
                        <MarkdownText
                          content={selected.notes.trim()}
                          className="wb-font-inconsolata mt-[0.5rem]"
                        />
                      ) : (
                        <p className="wb-font-inconsolata mt-[0.375rem] text-[0.75rem] leading-[1.45] text-[var(--wb-text-primary)]">
                          No release notes were provided.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <label className="flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
                    <span className="sr-only">Search versions</span>
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search versions"
                      className="min-w-[8rem] rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)] outline-none focus:ring-1 focus:ring-[var(--wb-accent)]"
                    />
                  </label>
                  {error && (
                    <p
                      role="alert"
                      className="text-[0.75rem] text-[var(--wb-danger)]"
                    >
                      {error}
                    </p>
                  )}
                  <div className="wb-mobile-hide-y-scrollbar min-h-0 flex-1 overflow-y-auto rounded-[0.375rem] bg-[var(--wb-bg-surface)] p-[0.25rem]">
                    {loading ? (
                      <p className="px-[0.625rem] py-[0.75rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
                        Loading releases…
                      </p>
                    ) : (
                      visible.map((release) => (
                        <button
                          key={release.id}
                          type="button"
                          onClick={() => {
                            setSelected(release);
                            setAsset(
                              release.assets.length === 1
                                ? release.assets[0]
                                : null,
                            );
                          }}
                          className="flex w-full items-center gap-[0.625rem] rounded-[0.25rem] px-[0.625rem] py-[0.5rem] text-left transition-colors hover:bg-[var(--wb-bg-surface-hover)]"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[0.8125rem] text-[var(--wb-text-primary)]">
                              {release.version}
                            </span>
                            <span className="block truncate text-[0.6875rem] text-[var(--wb-text-muted)]">
                              {dateLabel(release.releasedAt)} ·{" "}
                              {release.releaseType}
                            </span>
                          </span>
                          {release.installed && (
                            <span className="text-[0.6875rem] text-[var(--wb-accent)]">
                              Installed
                            </span>
                          )}
                        </button>
                      ))
                    )}
                    {!loading && visible.length === 0 && (
                      <p className="px-[0.625rem] py-[0.75rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
                        No compatible releases found.
                      </p>
                    )}
                    {!loading && hasMore && (
                      <button
                        type="button"
                        onClick={() => void loadMore()}
                        disabled={moreLoading}
                        className="w-full rounded-[0.25rem] px-[0.625rem] py-[0.5rem] text-left text-[0.75rem] text-[var(--wb-accent)] disabled:opacity-60"
                      >
                        {moreLoading ? "Loading…" : "Load more releases"}
                      </button>
                    )}
                  </div>
                </>
              )}
              <footer className="mt-auto flex justify-end gap-[0.5rem]">
                <button
                  type="button"
                  onClick={onClose}
                  className={buttonClass(true)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selected || working}
                  onClick={() => {
                    if (selected && selected.assets.length > 1 && !asset)
                      setAssetPickerOpen(true);
                    else if (asset) void queueInstall(asset);
                  }}
                  className={`${buttonClass()} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {working
                    ? "Adding to Downloads…"
                    : selected && selected.assets.length > 1 && !asset
                      ? "Choose file"
                      : "Install"}
                </button>
              </footer>
            </div>
          )}
        </div>
        {assetPickerOpen && selected && family && (
          <FilePicker
            files={selected.assets.map(
              (item, index): GameBananaModFile => ({
                id: index + 1,
                name: item.name,
                version: selected.version,
                size: item.size,
                downloadUrl: item.url,
              }),
            )}
            sources={[]}
            modName={`${family.name} ${selected.version}`}
            artwork={engineBanner(family.id)}
            title="Choose an engine file"
            actionLabel="Install engine"
            providerIcon={engineIcon(family.icon)}
            onClose={() => setAssetPickerOpen(false)}
            onSelectFile={(file) => queueInstall(selected.assets[file.id - 1])}
          />
        )}
      </section>
    </div>
  );
}
