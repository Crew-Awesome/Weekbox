import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { enqueueDownload } from "core/native/downloads/downloadService";
import {
  getEngineReleases,
  type EngineAsset,
  type EngineFamily,
  type EngineRelease,
} from "core/native/engines/engineService";
import type { GameBananaModFile } from "core/native/gamebanana/modProfile";
import { FilePicker } from "features/browse/mod-details/FilePicker";
import { EngineReleaseList } from "features/library/engines/EngineReleaseList";
import { EngineReleaseOverview } from "features/library/engines/EngineReleaseOverview";
import { engineBanner } from "features/library/engines/engineBanners";
import { engineIcon } from "features/library/engines/engineIcons";
import { EngineIcon, buttonClass } from "features/library/engines/engineUi";

function sortReleasesByDate(
  releases: Iterable<EngineRelease>,
): EngineRelease[] {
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
  const { t } = useTranslation();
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
        ...Object.fromEntries(
          results.map(([channel, page]) => [channel, page]),
        ),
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
            {t("engines.add")}
          </h2>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-[13rem_minmax(0,1fr)]">
          <aside
            className="wb-mobile-hide-y-scrollbar flex min-h-0 flex-row gap-[0.25rem] overflow-x-auto bg-[var(--wb-bg-surface)] p-[0.5rem] sm:flex-col sm:overflow-y-auto"
            aria-label={t("nav.engineFamilies")}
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
                {t("engines.noFamiliesWeb")}
              </p>
              <button
                type="button"
                onClick={onClose}
                className={buttonClass(true)}
              >
                {t("common.close")}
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
                <EngineReleaseOverview
                  selected={selected}
                  asset={asset}
                  error={error}
                  onBack={() => {
                    setSelected(null);
                    setAsset(null);
                  }}
                />
              ) : (
                <EngineReleaseList
                  search={search}
                  onSearchChange={setSearch}
                  error={error}
                  loading={loading}
                  visible={visible}
                  hasMore={hasMore}
                  moreLoading={moreLoading}
                  onLoadMore={() => void loadMore()}
                  onSelectRelease={(release) => {
                    setSelected(release);
                    setAsset(
                      release.assets.length === 1 ? release.assets[0] : null,
                    );
                  }}
                />
              )}
              <footer className="mt-auto flex justify-end gap-[0.5rem]">
                <button
                  type="button"
                  onClick={onClose}
                  className={buttonClass(true)}
                >
                  {t("common.cancel")}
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
            files={selected.assets.map((item, index): GameBananaModFile => ({
              id: index + 1,
              name: item.name,
              version: selected.version,
              size: item.size,
              downloadUrl: item.url,
            }))}
            sources={[]}
            modName={`${family.name} ${selected.version}`}
            artwork={engineBanner(family.id)}
            title={t("engines.chooseEngineFolder")}
            actionLabel={t("engines.install")}
            providerIcon={engineIcon(family.icon)}
            onClose={() => setAssetPickerOpen(false)}
            onSelectFile={(file) => queueInstall(selected.assets[file.id - 1])}
          />
        )}
      </section>
    </div>
  );
}
