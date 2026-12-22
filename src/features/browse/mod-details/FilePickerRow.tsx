import dropboxIcon from "assets/icons/services/dropbox.svg";
import gamebananaServiceIcon from "assets/icons/services/gamebanana.webp";
import githubIcon from "assets/icons/services/github.svg";
import googleDriveIcon from "assets/icons/services/google-drive.svg";
import linkIcon from "assets/icons/services/link.svg";
import mediaFireIcon from "assets/icons/services/mediafire.svg";
import megaIcon from "assets/icons/services/mega.svg";
import {
  formatFileSize,
  type GameBananaAlternateFileSource,
  type GameBananaModFile,
  type GameBananaPublicFileMetadata,
} from "core/native/gamebanana/modProfile";

export type FileSelection =
  | { type: "file"; id: number }
  | { type: "source"; url: string };

const ROW_CLASS =
  "flex w-full items-center gap-[0.75rem] rounded-[0.375rem] border-0 px-[0.625rem] py-[0.625rem] text-left transition-colors";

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

function SelectionIndicator({ selected }: { selected: boolean }) {
  return (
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

export function FilePickerFileRow({
  file,
  providerIcon,
  selected,
  onSelect,
}: {
  file: GameBananaModFile;
  providerIcon: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`${ROW_CLASS} ${
        selected
          ? "bg-[var(--wb-accent)]/10 text-[var(--wb-text-topbar)]"
          : "bg-transparent text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-control)]"
      }`}
    >
      <ServiceIcon src={providerIcon} selected={selected} />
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
      <SelectionIndicator selected={selected} />
    </button>
  );
}

export function AlternateFileSourceRow({
  source,
  selected,
  onSelect,
  metadata,
}: {
  source: GameBananaAlternateFileSource;
  selected: boolean;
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
      className={`${ROW_CLASS} ${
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
      <SelectionIndicator selected={selected} />
    </button>
  );
}
