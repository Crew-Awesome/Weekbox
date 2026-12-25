import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { playUiSound } from "core/audio/uiSound";
import type { GameBananaModProfile } from "core/native/gamebanana/modProfile";
import type { LibraryMod } from "core/native/library/libraryService";
import {
  formatUpdated,
  isExecutableMod,
} from "features/browse/mod-details/modDetailsUtils";
import { useIsMobile } from "features/display/useIsMobile";

interface ModDetailsSidebarProps {
  profile: GameBananaModProfile;
  installedMod?: LibraryMod | null;
  launchError?: string | null;
  onOpenFilePicker: () => void;
  onPlayMod?: () => void;
}

function formatCategoryLabel(category: string): string {
  const normalized = category.trim().toLowerCase();
  if (
    normalized === "originals / full mods (base)" ||
    normalized === "base game mod folders"
  ) {
    return "Base Game";
  }
  return category;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0 px-[0.5rem] text-center first:pl-0 last:pr-0">
      <p className="truncate text-[1rem] leading-tight text-[var(--wb-text-topbar)]">
        {new Intl.NumberFormat().format(value)}
      </p>
      <p className="mt-[0.25rem] truncate text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
        {label}
      </p>
    </div>
  );
}

export function ModDetailsSidebar({
  profile,
  installedMod,
  launchError,
  onOpenFilePicker,
  onPlayMod,
}: ModDetailsSidebarProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const mobileExecutableBlocked =
    isMobile && !installedMod && isExecutableMod(profile);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyShareLink = async () => {
    const shareUrl = `weekbox://mod/${profile.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = shareUrl;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    playUiSound("toggleOn");
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1500);
  };

  const details = [
    ["Version", profile.version || "Not specified"],
    ["Category", formatCategoryLabel(profile.category)],
    ...(profile.updateCount > 0
      ? [
          ["Updated", formatUpdated(profile.updatedAt)],
          ["Updates", String(profile.updateCount)],
        ]
      : []),
  ];

  return (
    <aside className="min-w-0 lg:sticky lg:top-[1rem] lg:mt-[3.625rem]">
      {profile.cover && (
        <div className="mb-[0.875rem] aspect-video overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)]">
          <img
            src={profile.cover}
            alt={profile.name}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      <div className="flex w-full items-center gap-[0.5rem]">
        {installedMod ? (
          <button
            type="button"
            onClick={onPlayMod}
            className="flex h-[2.875rem] flex-1 min-w-0 items-center justify-center gap-[0.625rem] rounded-[0.375rem] border-0 bg-[var(--wb-accent)] px-[1rem] text-[0.9375rem] text-[var(--wb-bg-app)] transition-opacity hover:opacity-85"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="h-[1.125rem] w-[1.125rem] fill-current"
            >
              <path d="M5.5 3.75 16 10 5.5 16.25V3.75Z" />
            </svg>
            {t("browse.ui.playMod")}
          </button>
        ) : (
          <button
            type="button"
            disabled={mobileExecutableBlocked}
            onClick={onOpenFilePicker}
            className={`flex h-[2.875rem] flex-1 min-w-0 items-center justify-center gap-[0.625rem] rounded-[0.375rem] border-0 bg-[var(--wb-accent)] px-[1rem] text-[0.9375rem] text-[var(--wb-bg-app)] transition-opacity ${
              mobileExecutableBlocked
                ? "cursor-not-allowed opacity-45"
                : "hover:opacity-85"
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="h-[1.125rem] w-[1.125rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]"
            >
              <path d="M10 2.75v9m0 0 3.25-3.25M10 11.75 6.75 8.5M3.5 12.75v3.5h13v-3.5" />
            </svg>
            {t("browse.ui.getMod")}
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleCopyShareLink()}
          aria-label={
            copied ? t("browse.linkCopied") : t("browse.copyShareLink")
          }
          className={`grid h-[2.875rem] w-[2.875rem] flex-none place-items-center rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] transition-colors cursor-pointer ${
            copied
              ? "text-[var(--wb-accent)]"
              : "text-[var(--wb-text-topbar)] hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)]"
          }`}
        >
          {copied ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="h-[1.125rem] w-[1.125rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px]"
            >
              <path d="M4.5 10.5 8.25 14.25 15.5 6.25" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="h-[1.125rem] w-[1.125rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]"
            >
              <circle cx="14.5" cy="4.75" r="2.25" />
              <circle cx="5.5" cy="10" r="2.25" />
              <circle cx="14.5" cy="15.25" r="2.25" />
              <path d="m7.5 8.85 5-2.95M7.5 11.15l5 2.95" />
            </svg>
          )}
        </button>
      </div>

      {mobileExecutableBlocked && (
        <p className="mt-[0.5rem] text-center text-[0.75rem] text-[var(--wb-text-muted)]">
          {t("browse.ui.executableUnavailableMobile")}
        </p>
      )}

      {launchError && (
        <p className="mt-[0.5rem] text-center text-[0.75rem] text-red-400">
          {launchError}
        </p>
      )}

      <div className="mt-[1.125rem] grid grid-cols-3 pb-[1rem]">
        <Stat label="Downloads" value={profile.downloadCount} />
        <Stat label="Likes" value={profile.likeCount} />
        <Stat label="Comments" value={profile.commentCount} />
      </div>

      <dl className="mt-[0.75rem] grid grid-cols-2 gap-[0.5rem] text-[0.8125rem]">
        {details.map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.625rem] py-[0.625rem] text-center"
          >
            <dd className="m-0 break-words text-[1.0625rem] leading-tight text-[var(--wb-text-topbar)]">
              {value}
            </dd>
            <dt className="mt-[0.25rem] text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
              {label}
            </dt>
          </div>
        ))}
      </dl>

      {!!profile.aiUsage?.length && (
        <section
          aria-label={t("nav.aiDisclosure")}
          className="mt-[0.75rem] rounded-[0.375rem] bg-amber-400/[0.08] p-[0.625rem]"
        >
          <h2 className="flex items-center gap-[0.375rem] text-[0.6875rem] uppercase tracking-[0.05em] text-[var(--wb-text-topbar)]">
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="h-[0.875rem] w-[0.875rem] flex-none fill-none stroke-amber-300/75 [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.5px]"
            >
              <path d="M10 2.75 18 17H2L10 2.75Z" />
              <path d="M10 7v4.25M10 14.25v.1" />
            </svg>
            {t("browse.ui.aiAssisted")}
          </h2>
          <div className="mt-[0.375rem] grid grid-cols-1 gap-y-[0.25rem]">
            {profile.aiUsage.map(({ category, level }) => {
              const severityColor =
                level === "Minor"
                  ? "text-[var(--wb-text-muted)]"
                  : level === "Moderate"
                    ? "text-amber-200/75"
                    : "text-orange-200/75";
              return (
                <div
                  key={category}
                  className="flex min-w-0 items-center justify-between gap-[0.75rem] text-[0.75rem]"
                >
                  <span className="min-w-0 truncate text-[var(--wb-text-dropdown)]">
                    {category}
                  </span>
                  <span className={`flex-none ${severityColor}`}>{level}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </aside>
  );
}
