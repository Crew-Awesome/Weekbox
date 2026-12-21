import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { enqueueDownload } from "core/native/downloads/downloadService";
import { FilePicker } from "features/browse/mod-details/FilePicker";
import type { GameBananaModFile } from "core/native/gamebanana/modProfile";
import {
  duplicateEngineInstance,
  getEngineFamilies,
  getEngineInstances,
  getEngineReleases,
  importEngineFolder,
  inspectEngineFolder,
  isEngineRunning,
  launchEngineInstance,
  openEngineInstanceFolder,
  renameEngineInstance,
  repairEngineInstance,
  setEngineInstanceIcon,
  stopEngineInstance,
  uninstallEngineInstance,
  type EngineAsset,
  type EngineFamily,
  type EngineInstance,
  type EngineRelease,
} from "core/native/engines/engineService";
import { engineIcon } from "features/library/engines/engineIcons";
import { engineBanner } from "features/library/engines/engineBanners";
import {
  getLibraryMods,
  listenForLibraryChanges,
  setLibraryModEngine,
  type LibraryMod,
} from "core/native/library/libraryService";
import { MarkdownText } from "components/atoms/MarkdownText";
import { UiIcon } from "components/atoms/UiIcon";
import { useAnchoredMenu } from "components/molecules/useAnchoredMenu";

type Workflow = "add" | "import" | null;

function formatSize(size: number) {
  if (!size) return "Size unavailable";
  const units = ["B", "KB", "MB", "GB"];
  let value = size;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function dateLabel(value?: string) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Date unavailable"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function buttonClass(subtle = false) {
  return `rounded-[0.375rem] px-[0.75rem] py-[0.5rem] text-[0.8125rem] transition-colors ${subtle ? "bg-transparent text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]" : "bg-[var(--wb-accent)] text-[var(--wb-bg-app)] hover:opacity-85"}`;
}

function Icon({
  src,
  name,
  size = "h-9 w-9",
}: {
  src: string;
  name: string;
  size?: string;
}) {
  return (
    <img
      src={src}
      alt=""
      aria-label={`${name} icon`}
      className={`${size} flex-none object-contain`}
    />
  );
}

function MenuActionIcon({ action }: { action: string }) {
  const common = "h-[1.125rem] w-[1.125rem] flex-none";
  if (action === "launch")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M4 2.8c0-.6.65-.96 1.15-.64l7 4.4a.75.75 0 0 1 0 1.27l-7 4.4A.75.75 0 0 1 4 11.6V2.8Z" />
      </svg>
    );
  if (action === "stop")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-hidden="true"
      >
        <rect x="3" y="3" width="10" height="10" rx="1.5" />
      </svg>
    );
  if (action === "rename")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m9.8 3.2 3 3M3 13l2.8-.6 7.6-7.6a1.4 1.4 0 0 0-2-2l-7.6 7.6L3 13Z" />
      </svg>
    );
  if (action === "icon")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
        <circle cx="5.2" cy="5.6" r="1" />
        <path d="m3 11 3.2-3 2.2 2 1.7-1.5 2.9 2.7" />
      </svg>
    );
  if (action === "duplicate")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        aria-hidden="true"
      >
        <rect x="5" y="5" width="8" height="8" rx="1.2" />
        <path d="M10.5 5V3.8A1.3 1.3 0 0 0 9.2 2.5H3.8a1.3 1.3 0 0 0-1.3 1.3v5.4a1.3 1.3 0 0 0 1.3 1.3H5" />
      </svg>
    );
  if (action === "folder")
    return <UiIcon name="folder" className={common} />;
  if (action === "notes")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M4 2.5h5l3 3v8H4zM9 2.8v3h2.8M6 8h4M6 10.5h4" />
      </svg>
    );
  return (
    <svg
      className={common}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 4.5h11M6 4.5V3h4v1.5m2.3 0-.5 8.2H4.2l-.5-8.2M6.5 7v3.5M9.5 7v3.5" />
    </svg>
  );
}

function EngineInstanceContextMenu({
  instance,
  open,
  running,
  onToggle,
  onAction,
}: {
  instance: EngineInstance;
  open: boolean;
  running: boolean;
  onToggle: () => void;
  onAction: (action: string, instance: EngineInstance) => void;
}) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuStyle = useAnchoredMenu({ open, anchorRef, menuRef, align: "end" });
  const actions = [
    [running ? "stop" : "launch", running ? "Stop" : "Launch"],
    ...(instance.missing ? [["repair", "Locate installation"]] : []),
    ["rename", "Rename"],
    ["icon", "Change icon"],
    ["duplicate", "Duplicate"],
    ["folder", "Open folder"],
    ["notes", "Release notes"],
    ["uninstall", "Uninstall"],
  ];

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-label={`Manage ${instance.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        className={`${buttonClass(true)} px-[0.5rem]`}
      >
        <svg
          className="h-5 w-5"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <circle cx="4" cy="10" r="1.4" />
          <circle cx="10" cy="10" r="1.4" />
          <circle cx="16" cy="10" r="1.4" />
        </svg>
      </button>
      {open && (
        <div
          ref={menuRef}
          style={menuStyle}
          role="menu"
          className="z-20 flex w-[12rem] flex-col overflow-y-auto rounded-[0.5rem] bg-[var(--wb-bg-surface-hover)] p-[0.25rem]"
        >
          {actions.map(([action, label]) => (
            <button
              type="button"
              role="menuitem"
              key={action}
              disabled={
                (action === "notes" && !instance.releaseNotesUrl) ||
                (action === "launch" && instance.missing)
              }
              onClick={(event) => {
                event.stopPropagation();
                onAction(action, instance);
              }}
              className={`flex items-center gap-[0.625rem] rounded-[0.375rem] px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] disabled:opacity-40 ${action === "uninstall" ? "text-[var(--wb-danger)] hover:bg-[var(--wb-bg-surface-active)]" : "text-[var(--wb-text-primary)] hover:bg-[var(--wb-bg-surface-active)]"}`}
            >
              <MenuActionIcon action={action} />
              {label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function ThemedChoice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuStyle = useAnchoredMenu({ open, anchorRef, menuRef });
  const selected = options.find((item) => item.value === value)?.label ?? value;
  return (
    <div className="relative flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
      <span>{label}</span>
      <button
        ref={anchorRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex items-center justify-between gap-[0.75rem] rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] text-[var(--wb-text-primary)]"
      >
        <span className="truncate">{selected}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div
          ref={menuRef}
          style={menuStyle}
          role="listbox"
          aria-label={label}
          className="z-30 flex w-[min(100%,calc(100vw-1rem))] flex-col overflow-y-auto rounded-[0.375rem] bg-[var(--wb-bg-surface-hover)] p-[0.25rem] shadow-lg"
        >
          {options.map((item) => (
            <button
              key={item.value}
              type="button"
              role="option"
              aria-selected={item.value === value}
              onClick={() => {
                onChange(item.value);
                setOpen(false);
              }}
              className={`block w-full truncate rounded-[0.25rem] px-[0.5rem] py-[0.375rem] text-left text-[0.75rem] ${item.value === value ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-primary)] hover:bg-[var(--wb-bg-surface-active)]"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function EngineFamilyPicker({
  families,
  value,
  onChange,
}: {
  families: EngineFamily[];
  value: EngineFamily;
  onChange: (family: EngineFamily) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuStyle = useAnchoredMenu({ open, anchorRef, menuRef });
  return (
    <div className="relative flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
      <span>Engine family</span>
      <button
        ref={anchorRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-[2.5rem] items-center gap-[0.625rem] rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] text-left text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-surface-hover)]"
      >
        <Icon src={engineIcon(value.icon)} name={value.name} size="h-6 w-6" />
        <span className="min-w-0 flex-1 truncate">{value.name}</span>
        <span aria-hidden="true" className="text-[var(--wb-text-muted)]">
          ▾
        </span>
      </button>
      {open && (
        <div
          ref={menuRef}
          style={menuStyle}
          role="listbox"
          aria-label="Engine family"
          className="wb-mobile-hide-y-scrollbar z-40 flex w-[min(100%,calc(100vw-1rem))] flex-col overflow-y-auto rounded-[0.375rem] bg-[var(--wb-bg-surface-hover)] p-[0.25rem]"
        >
          {families.map((family) => (
            <button
              key={family.id}
              type="button"
              role="option"
              aria-selected={family.id === value.id}
              onClick={() => {
                onChange(family);
                setOpen(false);
              }}
              className={`flex w-full items-center gap-[0.5rem] rounded-[0.25rem] px-[0.5rem] py-[0.375rem] text-left text-[0.75rem] transition-colors ${family.id === value.id ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-primary)] hover:bg-[var(--wb-bg-surface-active)]"}`}
            >
              <Icon
                src={engineIcon(family.icon)}
                name={family.name}
                size="h-6 w-6"
              />
              <span className="truncate">{family.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AddEngineDialog({
  families,
  onClose,
  onInstalled,
  onImportCustom,
}: {
  families: EngineFamily[];
  onClose: () => void;
  onInstalled: () => void;
  onImportCustom: () => void;
}) {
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
        for (const [channel, result] of results) {
          for (const release of result.items) unique.set(release.id, release);
          setPages((current) => ({ ...current, [channel]: 1 }));
          setChannelMore((current) => ({
            ...current,
            [channel]: result.hasMore,
          }));
        }
        setReleases(
          [...unique.values()].sort(
            (a, b) =>
              (Date.parse(b.releasedAt ?? "") || 0) -
              (Date.parse(a.releasedAt ?? "") || 0),
          ),
        );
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

  const visible = useMemo(
    () =>
      releases.filter((release) =>
        `${release.version} ${release.title}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [releases, search],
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
        return [...unique.values()].sort(
          (a, b) =>
            (Date.parse(b.releasedAt ?? "") || 0) -
            (Date.parse(a.releasedAt ?? "") || 0),
        );
      });
      setPages((current) =>
        Object.fromEntries([
          ...Object.entries(current),
          ...results.map(([channel, page]) => [channel, page]),
        ]),
      );
      setChannelMore((current) =>
        Object.fromEntries([
          ...Object.entries(current),
          ...results.map(([channel, , result]) => [channel, result.hasMore]),
        ]),
      );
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
                <Icon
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
                <Icon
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
                    {!loading && Object.values(channelMore).some(Boolean) && (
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

function ImportEngineDialog({
  families,
  onClose,
  onImported,
}: {
  families: EngineFamily[];
  onClose: () => void;
  onImported: () => void;
}) {
  const [path, setPath] = useState("");
  const [inspection, setInspection] = useState<{
    path: string;
    executables: string[];
    modDirectories: string[];
    familyId?: string;
    version?: string;
  } | null>(null);
  const [family, setFamily] = useState(
    families.find((item) => item.id === "custom") ?? families[0],
  );
  const [name, setName] = useState("");
  const [version, setVersion] = useState("Local");
  const [executable, setExecutable] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [archive, setArchive] = useState(false);
  const selectFolder = async () => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Choose an engine folder",
    });
    if (!selected || Array.isArray(selected)) return;
    setPath(selected);
    setArchive(false);
    setError(null);
    try {
      const result = await inspectEngineFolder(selected);
      setInspection(result);
      setName(result.path);
      setExecutable(result.executables.length === 1 ? result.executables[0] : "");
      if (result.familyId)
        setFamily(
          families.find((item) => item.id === result.familyId) ?? family,
        );
      if (result.version) setVersion(result.version);
    } catch (reason) {
      setInspection(null);
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const selectArchive = async () => {
    const selected = await open({
      multiple: false,
      title: "Choose an engine archive",
      filters: [
        { name: "Engine archives", extensions: ["zip", "7z", "rar", "tar", "gz"] },
      ],
    });
    if (!selected || Array.isArray(selected)) return;
    const fileName = selected.split(/[\\/]/).pop() ?? "Imported Engine";
    const baseName = fileName.replace(/\.(?:tar\.gz|tgz|zip|7z|rar|gz)$/i, "");
    const normalizedName = baseName
      .normalize("NFKD")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .toLocaleLowerCase();
    const detectedFamily = families.find((item) => {
      if (item.id === "custom") return false;
      const familyName = item.name
        .normalize("NFKD")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .toLocaleLowerCase();
      return (
        normalizedName.includes(item.id.toLocaleLowerCase()) ||
        (familyName.length > 4 && normalizedName.includes(familyName))
      );
    });
    const detectedVersion =
      baseName.match(/(?:^|[^\d])v?(\d+\.\d+(?:\.\d+)?)(?:$|[^\d])/i)?.[1];
    setPath(selected);
    setArchive(true);
    setInspection(null);
    setName(baseName);
    setExecutable("");
    setVersion(detectedVersion ?? "Local");
    if (detectedFamily) setFamily(detectedFamily);
    setError(null);
  };
  const submit = async () => {
    if (!path || (!archive && !executable)) return;
    setWorking(true);
    setError(null);
    try {
      if (archive) {
        await enqueueDownload({
          kind: "engine",
          name: name.trim(),
          url: "",
          localPath: path,
          fileName: path.split(/[\\/]/).pop(),
          engine: {
            familyId: family.id,
            familyName: family.name,
            instanceName: name.trim(),
            version: version.trim() || "Local",
            icon: family.icon,
          },
        });
      } else {
        await importEngineFolder({
          sourcePath: path,
          familyId: family.id,
          familyName: family.name,
          name: name.trim(),
          version: version.trim() || "Local",
          executable,
          icon: family.icon,
          copyIntoLibrary: true,
          modDirectories: inspection?.modDirectories ?? [],
        });
      }
      onImported();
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
        aria-labelledby="import-engine-title"
        className="flex max-h-[85vh] w-full max-w-[30rem] flex-col gap-[0.625rem] overflow-y-auto rounded-[0.75rem] bg-[var(--wb-bg-app)] p-[1rem] text-[var(--wb-text-primary)]"
      >
        <header className="flex items-center justify-between">
          <h2
            id="import-engine-title"
            className="font-[var(--wb-font-primary)] text-[1.125rem] uppercase"
          >
            Import engine
          </h2>
        </header>
        <div className="grid grid-cols-2 gap-[0.625rem]">
          <button
            type="button"
            onClick={() => void selectFolder()}
            className="flex min-h-[5.5rem] flex-col items-center justify-center gap-[0.5rem] rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[0.75rem] text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-accent)]"
          >
            <UiIcon name="folder" className="h-8 w-8" />
            Choose engine folder
          </button>
          <button
            type="button"
            onClick={() => void selectArchive()}
            className="flex min-h-[5.5rem] flex-col items-center justify-center gap-[0.5rem] rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[0.75rem] text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-accent)]"
          >
            <UiIcon name="collections" className="h-8 w-8" />
            Choose engine archive
          </button>
        </div>
        {path && (
          <>
            <p className="truncate text-[0.6875rem] text-[var(--wb-text-muted)]">
              {path}
            </p>
            <EngineFamilyPicker
              families={families}
              value={family}
              onChange={setFamily}
            />
            <label className="flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
              Instance name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)]"
              />
            </label>
            <label className="flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
              Version name
              <input
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                className="rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)]"
              />
            </label>
            {inspection && inspection.executables.length > 1 && (
              <ThemedChoice
                label="Executable"
                value={executable}
                options={inspection.executables.map((item) => ({
                  value: item,
                  label: item,
                }))}
                onChange={setExecutable}
              />
            )}
            {inspection && inspection.executables.length === 1 && (
              <p className="text-[0.75rem] text-[var(--wb-text-muted)]">
                Executable: {inspection.executables[0]}
              </p>
            )}
            {archive && (
              <p className="text-[0.75rem] text-[var(--wb-text-muted)]">
                WeekBox will detect the executable after extraction.
              </p>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-[0.75rem] text-[var(--wb-danger)]">
            {error}
          </p>
        )}
        <footer className="mt-[0.25rem] flex justify-end gap-[0.5rem]">
          <button type="button" onClick={onClose} className={buttonClass(true)}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!path || !name.trim() || (!archive && !executable) || working}
            onClick={() => void submit()}
            className={`${buttonClass()} disabled:opacity-50`}
          >
            {working ? "Copying…" : "Import engine"}
          </button>
        </footer>
      </section>
    </div>
  );
}

export function EnginesView() {
  const [families, setFamilies] = useState<EngineFamily[]>([]);
  const [instances, setInstances] = useState<EngineInstance[]>([]);
  const [runningIds, setRunningIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [workflow, setWorkflow] = useState<Workflow>(null);
  const [contextId, setContextId] = useState<string | null>(null);
  const [selectedFamily, setSelectedFamily] = useState<string | null>(null);
  const [pendingRename, setPendingRename] = useState<EngineInstance | null>(
    null,
  );
  const [renameValue, setRenameValue] = useState("");
  const [pendingUninstall, setPendingUninstall] =
    useState<EngineInstance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dependencyResolution, setDependencyResolution] = useState<{
    engine: EngineInstance;
    mods: LibraryMod[];
    choices: Record<string, string>;
  } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [nextInstances, nextFamilies] = await Promise.all([
        getEngineInstances(),
        getEngineFamilies(),
      ]);
      setInstances(nextInstances);
      setFamilies(nextFamilies);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    void listenForLibraryChanges(() => {
      if (live) void refresh();
    })
      .then((unsubscribe) => {
        if (live) stop = unsubscribe;
        else unsubscribe();
      })
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : String(reason)),
      );
    return () => {
      live = false;
      stop?.();
    };
  }, [refresh]);
  useEffect(() => {
    let live = true;
    const check = async () => {
      const statuses = await Promise.all(
        instances.map(async (item) => ({
          id: item.id,
          running: await isEngineRunning(item.id).catch(() => false),
        })),
      );
      if (live)
        setRunningIds(
          statuses.filter((item) => item.running).map((item) => item.id),
        );
    };
    if (instances.length) {
      void check();
      const timer = window.setInterval(() => void check(), 2500);
      return () => {
        live = false;
        window.clearInterval(timer);
      };
    }
    return () => {
      live = false;
    };
  }, [instances]);
  useEffect(() => {
    const close = () => setContextId(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const visible = useMemo(
    () =>
      instances.filter(
        (item) =>
          (!selectedFamily || item.familyId === selectedFamily) &&
          `${item.name} ${item.familyName} ${item.version}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [instances, search, selectedFamily],
  );
  const act = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const handleMenu = async (action: string, instance: EngineInstance) => {
    setContextId(null);
    if (action === "launch") await act(() => launchEngineInstance(instance.id));
    if (action === "stop") await act(() => stopEngineInstance(instance.id));
    if (action === "rename") {
      setRenameValue(instance.name);
      setPendingRename(instance);
    }
    if (action === "duplicate")
      await act(() => duplicateEngineInstance(instance.id));
    if (action === "folder")
      await openEngineInstanceFolder(instance.id).catch((reason: unknown) =>
        setError(String(reason)),
      );
    if (action === "repair") {
      const path = await open({
        directory: true,
        multiple: false,
        title: `Locate ${instance.name}`,
      });
      if (path && typeof path === "string")
        await act(() => repairEngineInstance(instance.id, path));
    }
    if (action === "notes" && instance.releaseNotesUrl)
      await openUrl(instance.releaseNotesUrl).catch((reason: unknown) =>
        setError(String(reason)),
      );
    if (action === "uninstall") {
      const mods = await getLibraryMods().catch(() => []);
      const dependents = mods.filter((item) =>
        item.engineInstanceIds.includes(instance.id),
      );
      if (dependents.length)
        setDependencyResolution({
          engine: instance,
          mods: dependents,
          choices: Object.fromEntries(dependents.map((item) => [item.id, ""])),
        });
      else setPendingUninstall(instance);
    }
    if (action === "icon") {
      const path = await open({
        multiple: false,
        title: "Choose an engine icon",
        filters: [
          { name: "Image", extensions: ["png", "jpg", "jpeg", "webp"] },
        ],
      });
      if (path && typeof path === "string")
        await act(() => setEngineInstanceIcon(instance.id, path));
    }
  };

  return (
    <main
      className="wb-mobile-hide-y-scrollbar flex min-h-0 flex-1 flex-col gap-[0.875rem] overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label="Engines"
    >
      <header className="flex flex-wrap items-center gap-[0.75rem]">
        <label className="mr-auto flex w-full max-w-[17rem] items-center gap-[0.5rem] rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] py-[0.45rem] text-[0.75rem] text-[var(--wb-text-muted)] sm:w-[17rem]">
          <svg
            className="h-4 w-4 flex-none"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" />
          </svg>
          <input
            aria-label="Search installed engines"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search engines"
            className="min-w-0 flex-1 bg-transparent text-[0.8125rem] text-[var(--wb-text-primary)] outline-none placeholder:text-[var(--wb-text-muted)]"
          />
        </label>
        <div className="flex gap-[0.375rem]">
          <button
            type="button"
            onClick={() => setWorkflow("import")}
            className={buttonClass(true)}
          >
            Import Engine
          </button>
          <button
            type="button"
            onClick={() => setWorkflow("add")}
            className={buttonClass()}
          >
            Add Engine
          </button>
        </div>
      </header>
      {error && (
        <p
          role="alert"
          className="rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.75rem] py-[0.5rem] text-[0.75rem] text-[var(--wb-danger)]"
        >
          {error}
        </p>
      )}
      <nav
        className="flex flex-wrap items-center gap-[0.25rem]"
        aria-label="Filter engines by family"
      >
        <button
          type="button"
          onClick={() => setSelectedFamily(null)}
          className={`rounded-[0.375rem] px-[0.625rem] py-[0.375rem] text-[0.75rem] ${selectedFamily === null ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]"}`}
        >
          All{" "}
          <span className="ml-[0.25rem] tabular-nums">{instances.length}</span>
        </button>
        {families
          .filter((family) =>
            instances.some((item) => item.familyId === family.id),
          )
          .map((family) => {
            const count = instances.filter(
              (item) => item.familyId === family.id,
            ).length;
            return (
              <button
                key={family.id}
                type="button"
                onClick={() => setSelectedFamily(family.id)}
                aria-pressed={selectedFamily === family.id}
                className={`flex items-center gap-[0.375rem] rounded-[0.375rem] px-[0.5rem] py-[0.3rem] text-[0.75rem] ${selectedFamily === family.id ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]"}`}
              >
                <Icon
                  src={engineIcon(family.id)}
                  name={family.name}
                  size="h-5 w-5"
                />
                <span>{family.name}</span>
                <span className="tabular-nums">{count}</span>
              </button>
            );
          })}
      </nav>
      <section
        className="flex flex-col gap-[0.375rem]"
        aria-label="Installed engines"
      >
        {loading && (
          <p className="py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            Loading installed engines…
          </p>
        )}
        {!loading &&
          visible.map((instance) => {
            const running = runningIds.includes(instance.id);
            const defaultName = `${instance.familyName} ${instance.version}`
              .trim()
              .toLowerCase();
            const customName =
              instance.name.trim().toLowerCase() !== defaultName;
            return (
              <div
                key={instance.id}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setContextId(instance.id);
                }}
                className="relative flex min-w-0 flex-wrap items-center gap-x-[0.75rem] gap-y-[0.5rem] rounded-[0.5rem] bg-[var(--wb-bg-surface)] px-[0.75rem] py-[0.625rem] transition-colors hover:bg-[var(--wb-bg-surface-hover)] sm:flex-nowrap sm:px-[1rem]"
              >
                <Icon
                  src={engineIcon(instance.icon)}
                  name={instance.familyName}
                  size="h-11 w-11 sm:h-12 sm:w-12"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.9375rem] font-medium text-[var(--wb-text-primary)]">
                    {customName ? instance.name : instance.familyName}
                  </p>
                  <p className="truncate text-[0.75rem] text-[var(--wb-text-muted)]">
                    {customName ? instance.familyName : ""}
                    {instance.modAssociations.length
                      ? `${customName ? " · " : ""}${instance.modAssociations.length} ${instance.modAssociations.length === 1 ? "mod" : "mods"}`
                      : ""}
                  </p>
                </div>
                <span className="mr-auto text-[0.8125rem] tabular-nums text-[var(--wb-text-muted)] sm:mr-0">
                  {instance.version}
                </span>
                {instance.missing ? (
                  <span className="text-[0.75rem] text-[var(--wb-danger)]">
                    Missing
                  </span>
                ) : (
                  <span
                    className={`h-[0.45rem] w-[0.45rem] flex-none rounded-full ${running ? "bg-[var(--wb-accent)]" : "bg-[var(--wb-text-muted)] opacity-40"}`}
                    title={running ? "Running" : "Stopped"}
                  />
                )}
                <button
                  type="button"
                  disabled={instance.missing && !running}
                  onClick={() =>
                    void act(() =>
                      running
                        ? stopEngineInstance(instance.id)
                        : launchEngineInstance(instance.id),
                    )
                  }
                  className={`${buttonClass()} min-w-[5.25rem] disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  {running ? "Stop" : "Launch"}
                </button>
                <EngineInstanceContextMenu
                  instance={instance}
                  open={contextId === instance.id}
                  running={running}
                  onToggle={() =>
                    setContextId(contextId === instance.id ? null : instance.id)
                  }
                  onAction={(menuAction, selectedInstance) =>
                    void handleMenu(menuAction, selectedInstance)
                  }
                />
              </div>
            );
          })}
        {!loading && visible.length === 0 && (
          <p className="py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            {instances.length
              ? "No matching engine instances."
              : "No engines installed yet."}
          </p>
        )}
      </section>
      {dependencyResolution && (
        <div
          className="fixed inset-0 z-[500] grid place-items-center bg-black/65 p-[1rem]"
          onClick={() => setDependencyResolution(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="engine-dependency-title"
            className="w-full max-w-[34rem] rounded-[0.625rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-primary)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="engine-dependency-title" className="text-[1.125rem]">
              Resolve assigned mods
            </h2>
            <p className="mt-[0.375rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
              Choose another compatible engine for each mod, or leave it
              unassigned. The mod files stay in your library.
            </p>
            <div className="mt-[0.75rem] flex max-h-[45vh] flex-col gap-[0.375rem] overflow-y-auto">
              {dependencyResolution.mods.map((item) => (
                <label
                  key={item.id}
                  className="flex items-center justify-between gap-[0.75rem] rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.625rem] py-[0.5rem] text-[0.8125rem]"
                >
                  <span className="min-w-0 truncate">{item.name}</span>
                  <select
                    value={dependencyResolution.choices[item.id] ?? ""}
                    onChange={(event) =>
                      setDependencyResolution((current) =>
                        current
                          ? {
                              ...current,
                              choices: {
                                ...current.choices,
                                [item.id]: event.target.value,
                              },
                            }
                          : current,
                      )
                    }
                    className="max-w-[14rem] rounded-[0.3rem] bg-[var(--wb-bg-control-hover)] px-[0.4rem] py-[0.35rem] text-[0.75rem] text-[var(--wb-text-primary)]"
                  >
                    <option value="">Leave unassigned</option>
                    {instances
                      .filter(
                        (candidate) =>
                          candidate.id !== dependencyResolution.engine.id &&
                          candidate.familyId === item.engineFamilyId,
                      )
                      .map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.name}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="mt-[0.875rem] flex justify-end gap-[0.5rem]">
              <button
                type="button"
                className={buttonClass(true)}
                onClick={() => setDependencyResolution(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={buttonClass()}
                onClick={() =>
                  void (async () => {
                    const current = dependencyResolution;
                    if (!current) return;
                    setDependencyResolution(null);
                    await act(async () => {
                      for (const item of current.mods) {
                        const choice = current.choices[item.id];
                        await setLibraryModEngine(item.id, choice || undefined);
                      }
                      await uninstallEngineInstance(current.engine.id);
                    });
                  })()
                }
              >
                Resolve and uninstall
              </button>
            </div>
          </section>
        </div>
      )}
      {pendingRename && (
        <div
          className="fixed inset-0 z-[500] grid place-items-center bg-black/65 p-[1rem]"
          onClick={() => setPendingRename(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="engine-rename-title"
            className="w-full max-w-[26rem] rounded-[0.625rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-primary)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="engine-rename-title"
              className="font-[var(--wb-font-primary)] text-[1rem] uppercase"
            >
              Rename engine
            </h2>
            <label className="mt-[0.75rem] flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
              Instance name
              <input
                autoFocus
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.625rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)] outline-none focus:ring-1 focus:ring-[var(--wb-accent)]"
              />
            </label>
            <div className="mt-[0.875rem] flex justify-end gap-[0.5rem]">
              <button
                type="button"
                className={buttonClass(true)}
                onClick={() => setPendingRename(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!renameValue.trim()}
                className={`${buttonClass()} disabled:opacity-50`}
                onClick={() => {
                  const current = pendingRename;
                  setPendingRename(null);
                  if (current)
                    void act(() =>
                      renameEngineInstance(current.id, renameValue),
                    );
                }}
              >
                Save
              </button>
            </div>
          </section>
        </div>
      )}
      {pendingUninstall && (
        <div
          className="fixed inset-0 z-[500] grid place-items-center bg-black/65 p-[1rem]"
          onClick={() => setPendingUninstall(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="engine-uninstall-title"
            className="w-full max-w-[26rem] rounded-[0.625rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-primary)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="engine-uninstall-title"
              className="font-[var(--wb-font-primary)] text-[1rem] uppercase"
            >
              Uninstall engine?
            </h2>
            <p className="mt-[0.5rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
              {pendingUninstall.name} will be permanently removed from WeekBox
              {pendingUninstall.ownership === "managed"
                ? ", and its files will be deleted"
                : ". Its files will remain in their current location"}
              .
            </p>
            <div className="mt-[0.875rem] flex justify-end gap-[0.5rem]">
              <button
                type="button"
                className={buttonClass(true)}
                onClick={() => setPendingUninstall(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-[0.375rem] bg-[var(--wb-danger)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-bg-app)]"
                onClick={() => {
                  const current = pendingUninstall;
                  setPendingUninstall(null);
                  if (current)
                    void act(() => uninstallEngineInstance(current.id));
                }}
              >
                Uninstall
              </button>
            </div>
          </section>
        </div>
      )}
      {workflow === "add" && (
        <AddEngineDialog
          families={families}
          onClose={() => setWorkflow(null)}
          onInstalled={() => void refresh()}
          onImportCustom={() => setWorkflow("import")}
        />
      )}
      {workflow === "import" && (
        <ImportEngineDialog
          families={families}
          onClose={() => setWorkflow(null)}
          onImported={() => void refresh()}
        />
      )}
    </main>
  );
}
