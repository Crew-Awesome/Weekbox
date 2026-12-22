import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import dropboxIcon from "assets/icons/services/dropbox.svg";
import gamebananaServiceIcon from "assets/icons/services/gamebanana.webp";
import githubIcon from "assets/icons/services/github.svg";
import googleDriveIcon from "assets/icons/services/google-drive.svg";
import linkIcon from "assets/icons/services/link.svg";
import mediaFireIcon from "assets/icons/services/mediafire.svg";
import megaIcon from "assets/icons/services/mega.svg";
import { enqueueDownload } from "core/native/downloads/downloadService";
import {
  formatFileSize,
  getGameBananaPublicFileMetadata,
  type GameBananaAlternateFileSource,
  type GameBananaPublicFileMetadata,
  type GameBananaModFile,
} from "core/native/gamebanana/modProfile";
import { openExternalLink } from "features/browse/mod-details/modDetailsUtils";
import { UiIcon } from "components/atoms/UiIcon";

type FileSelection =
  { type: "file"; id: number } | { type: "source"; url: string };

export interface ModDownloadMetadata {
  version?: string;
  source?: string;
  gamebananaId?: string;
  gamebananaType?: string;
  sourceUrl?: string;
  engineFamilyId?: string;
  engineFamilyName?: string;
  gamebananaCategoryId?: number;
  creator?: string;
  creatorAvatar?: string;
}

interface FilePickerProps {
  files: GameBananaModFile[];
  sources: GameBananaAlternateFileSource[];
  modName: string;
  artwork?: string;
  onClose: () => void;
  title?: string;
  actionLabel?: string;
  providerIcon?: string;
  onSelectFile?: (file: GameBananaModFile) => Promise<void>;
  modMetadata?: ModDownloadMetadata;
}

export function ServiceIcon({
  src,
  selected = false,
}: {
  src: string;
  selected?: boolean;
}) {
  const mask = `url("${src}")`;
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-6 w-6 flex-none ${
        selected ? "bg-[var(--wb-accent)]" : "bg-[var(--wb-text-muted)]"
      }`}
      style={{
        maskImage: mask,
        WebkitMaskImage: mask,
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "center",
        WebkitMaskPosition: "center",
        maskSize: "contain",
        WebkitMaskSize: "contain",
      }}
    />
  );
}

function alternateFileSourceIcon(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    if (host === "gamebanana.com" || host.endsWith(".gamebanana.com")) {
      return gamebananaServiceIcon;
    }
    if (["drive.google.com", "docs.google.com"].includes(host)) {
      return googleDriveIcon;
    }
    if (
      host === "mediafire.com" ||
      host.endsWith(".mediafire.com") ||
      host === "mfi.re"
    ) {
      return mediaFireIcon;
    }
    if (host === "mega.nz" || host === "mega.co.nz") return megaIcon;
    if (
      host === "dropbox.com" ||
      host.endsWith(".dropbox.com") ||
      host === "dropboxusercontent.com" ||
      host.endsWith(".dropboxusercontent.com")
    ) {
      return dropboxIcon;
    }
    if (
      host === "github.com" ||
      host.endsWith(".github.com") ||
      host === "githubusercontent.com"
    ) {
      return githubIcon;
    }
  } catch {
    return linkIcon;
  }
  return linkIcon;
}

function alternateFileSourceHost(
  source: GameBananaAlternateFileSource,
): string {
  try {
    const url = new URL(source.url);
    return url.hostname.replace(/^www\./, "") || "Magnet link";
  } catch {
    return "External source";
  }
}

function canCheckExternalDownload(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      !["mega.nz", "mega.co.nz"].includes(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function AlternateFileSourceRow({
  source,
  selected,
  rowClass,
  selectIcon,
  onSelect,
  metadata,
}: {
  source: GameBananaAlternateFileSource;
  selected: boolean;
  rowClass: string;
  selectIcon: (selected: boolean) => ReactNode;
  onSelect: () => void;
  metadata?: GameBananaPublicFileMetadata | null;
}) {
  const details = [
    metadata?.filename,
    metadata?.size !== undefined ? formatFileSize(metadata.size) : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`${rowClass} ${
        selected
          ? "bg-[var(--wb-accent)]/10 text-[var(--wb-text-topbar)]"
          : "bg-transparent text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-control)]"
      }`}
    >
      <ServiceIcon
        src={alternateFileSourceIcon(source.url)}
        selected={selected}
      />
      <span className="min-w-0 flex-1">
        <span className="block [overflow-wrap:anywhere] text-[0.875rem] leading-[1.35]">
          {source.description || alternateFileSourceHost(source)}
        </span>
        <span className="mt-[0.125rem] block [overflow-wrap:anywhere] text-[0.75rem] leading-[1.35] text-[var(--wb-text-muted)]">
          {details || alternateFileSourceHost(source)}
        </span>
      </span>
      {selectIcon(selected)}
    </button>
  );
}

export function FilePicker({
  files,
  sources,
  modName,
  artwork,
  onClose,
  title = "Choose a file",
  actionLabel = "Download selected file",
  providerIcon = gamebananaServiceIcon,
  onSelectFile,
  modMetadata,
}: FilePickerProps) {
  const [queueing, setQueueing] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [sourceMetadata, setSourceMetadata] = useState<
    Record<string, GameBananaPublicFileMetadata | null>
  >({});
  const [selection, setSelection] = useState<FileSelection | null>(() =>
    files[0]
      ? { type: "file", id: files[0].id }
      : sources[0]
        ? { type: "source", url: sources[0].url }
        : null,
  );

  const selectedFile =
    selection?.type === "file"
      ? files.find((file) => file.id === selection.id)
      : undefined;
  const selectedSource =
    selection?.type === "source"
      ? sources.find((source) => source.url === selection.url)
      : undefined;

  useEffect(() => {
    let active = true;
    for (const source of sources) {
      void getGameBananaPublicFileMetadata(source.url).then((result) => {
        if (active) {
          setSourceMetadata((current) => ({
            ...current,
            [source.url]: result ?? null,
          }));
        }
      });
    }
    return () => {
      active = false;
    };
  }, [sources]);

  const rowClass =
    "flex w-full items-center gap-[0.75rem] rounded-[0.375rem] border-0 px-[0.625rem] py-[0.625rem] text-left transition-colors";
  const selectIcon = (selected: boolean) => (
    <span
      aria-hidden="true"
      className={`grid h-[1.125rem] w-[1.125rem] flex-none place-items-center rounded-full ${
        selected
          ? "bg-[var(--wb-accent)] text-[var(--wb-bg-stage)]"
          : "bg-[var(--wb-bg-control)] text-transparent"
      }`}
    >
      <svg
        viewBox="0 0 16 16"
        className="h-[0.75rem] w-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2px]"
      >
        <path d="m3.25 8.25 3 3 6.5-6.5" />
      </svg>
    </span>
  );

  return (
    <div
      className="fixed inset-0 z-[300] grid place-items-center bg-black/65 p-[1rem]"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="get-mod-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[min(85vh,40rem)] w-full max-w-[35rem] flex-col overflow-hidden rounded-[0.75rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] shadow-2xl"
      >
        <header className="flex items-center justify-between gap-[1rem] px-[1.25rem] pb-[0.75rem] pt-[1rem]">
          <h2
            id="get-mod-title"
            className="text-[1.125rem] uppercase tracking-[0.04em]"
          >
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] border-0 bg-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
          >
            <UiIcon name="close" className="h-4 w-4" />
          </button>
        </header>

        <div className="wb-mobile-hide-y-scrollbar min-h-0 flex-1 space-y-[0.25rem] overflow-y-auto px-[1rem] pb-[1rem]">
          {files.map((file) => {
            const isSelected =
              selection?.type === "file" && selection.id === file.id;
            return (
              <button
                key={file.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelection({ type: "file", id: file.id })}
                className={`${rowClass} ${
                  isSelected
                    ? "bg-[var(--wb-accent)]/10 text-[var(--wb-text-topbar)]"
                    : "bg-transparent text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-control)]"
                }`}
              >
                <ServiceIcon src={providerIcon} selected={isSelected} />
                <span className="min-w-0 flex-1">
                  <span className="block [overflow-wrap:anywhere] text-[0.875rem] leading-[1.35]">
                    {file.name}
                  </span>
                  <span className="mt-[0.125rem] block text-[0.75rem] leading-[1.35] text-[var(--wb-text-muted)]">
                    {file.version
                      ? `${file.version} (${formatFileSize(file.size)})`
                      : formatFileSize(file.size)}
                  </span>
                  {file.description && (
                    <span className="mt-[0.25rem] block [overflow-wrap:anywhere] text-[0.75rem] leading-[1.35] text-[var(--wb-text-muted)]">
                      {file.description}
                    </span>
                  )}
                </span>
                {selectIcon(isSelected)}
              </button>
            );
          })}

          {sources.map((source) => (
            <AlternateFileSourceRow
              key={source.url}
              source={source}
              selected={
                selection?.type === "source" && selection.url === source.url
              }
              rowClass={rowClass}
              selectIcon={selectIcon}
              onSelect={() => setSelection({ type: "source", url: source.url })}
              metadata={sourceMetadata[source.url]}
            />
          ))}

          {!files.length && !sources.length && (
            <p className="px-[0.625rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)]">
              No downloadable files are available.
            </p>
          )}
        </div>

        {(selectedFile || selectedSource) && (
          <footer className="flex justify-end px-[1.25rem] pb-[1rem] pt-[0.5rem]">
            {queueError && (
              <p
                role="alert"
                className="mr-auto self-center text-[0.75rem] text-[var(--wb-danger)]"
              >
                {queueError}
              </p>
            )}
            {selectedFile ? (
              <button
                type="button"
                disabled={queueing}
                onClick={() => {
                  setQueueing(true);
                  setQueueError(null);
                  const operation = onSelectFile
                    ? onSelectFile(selectedFile)
                    : enqueueDownload({
                        kind: "mod",
                        name: modName,
                        url: selectedFile.downloadUrl,
                        artwork,
                        fileName: selectedFile.name,
                        expectedSize: selectedFile.size,
                        mod: modMetadata,
                      }).then(() => undefined);
                  void operation.then(onClose).catch((reason: unknown) => {
                    setQueueing(false);
                    setQueueError(
                      reason instanceof Error ? reason.message : String(reason),
                    );
                  });
                }}
                className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-bg-app)] transition-opacity hover:opacity-85 disabled:cursor-wait disabled:opacity-60"
              >
                {queueing ? "Adding to Downloads…" : actionLabel}
              </button>
            ) : selectedSource ? (
              <div className="flex items-center gap-[0.5rem]">
                {sourceMetadata[selectedSource.url]?.downloadable ? (
                  <button
                    type="button"
                    disabled={queueing}
                    onClick={() => {
                      setQueueing(true);
                      setQueueError(null);
                      void enqueueDownload({
                        kind: "mod",
                        name: modName,
                        url: selectedSource.url,
                        artwork,
                        fileName: sourceMetadata[selectedSource.url]?.filename,
                        expectedSize: sourceMetadata[selectedSource.url]?.size,
                        mod: modMetadata,
                      })
                        .then(onClose)
                        .catch((reason: unknown) => {
                          setQueueing(false);
                          setQueueError(
                            reason instanceof Error ? reason.message : String(reason),
                          );
                        });
                    }}
                    className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-bg-app)] transition-opacity hover:opacity-85 disabled:cursor-wait disabled:opacity-60"
                  >
                    {queueing ? "Adding to Downloads…" : actionLabel}
                  </button>
                ) : sourceMetadata[selectedSource.url] === undefined &&
                  canCheckExternalDownload(selectedSource.url) ? (
                  <button
                    type="button"
                    disabled
                    className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-bg-app)] opacity-60"
                  >
                    Checking source…
                  </button>
                ) : null}
                <a
                  href={selectedSource.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => openExternalLink(event, selectedSource.url)}
                  className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-text-topbar)] no-underline transition-colors hover:bg-[var(--wb-bg-control-hover)]"
                >
                  Open source
                </a>
              </div>
            ) : null}
          </footer>
        )}
      </section>
    </div>
  );
}
