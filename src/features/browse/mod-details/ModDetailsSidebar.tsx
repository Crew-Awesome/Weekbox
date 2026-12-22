import type { GameBananaModProfile } from "core/native/gamebanana/modProfile";
import type { LibraryMod } from "core/native/library/libraryService";
import { formatUpdated } from "features/browse/mod-details/modDetailsUtils";

interface ModDetailsSidebarProps {
  profile: GameBananaModProfile;
  installedMod?: LibraryMod | null;
  launchError?: string | null;
  onOpenFilePicker: () => void;
  onPlayMod?: () => void;
}

function formatCategoryLabel(category: string): string {
  if (category.trim().toLowerCase() === "originals / full mods (base)") {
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
    <aside className="min-w-0 lg:sticky lg:top-[1rem]">
      {profile.cover && (
        <div className="mb-[0.875rem] aspect-video overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)]">
          <img
            src={profile.cover}
            alt={`${profile.name} cover artwork`}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      {installedMod ? (
        <button
          type="button"
          onClick={onPlayMod}
          className="flex h-[2.875rem] w-full items-center justify-center gap-[0.625rem] rounded-[0.375rem] border-0 bg-[var(--wb-accent)] px-[1rem] text-[0.9375rem] text-[#0e141b] transition-opacity hover:opacity-85"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="h-[1.125rem] w-[1.125rem] fill-current"
          >
            <path d="M5.5 3.75 16 10 5.5 16.25V3.75Z" />
          </svg>
          Play Mod
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpenFilePicker}
          className="flex h-[2.875rem] w-full items-center justify-center gap-[0.625rem] rounded-[0.375rem] border-0 bg-[var(--wb-accent)] px-[1rem] text-[0.9375rem] text-[#0e141b] transition-opacity hover:opacity-85"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="h-[1.125rem] w-[1.125rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]"
          >
            <path d="M10 2.75v9m0 0 3.25-3.25M10 11.75 6.75 8.5M3.5 12.75v3.5h13v-3.5" />
          </svg>
          Get Mod
        </button>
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
          aria-label="AI usage disclosure"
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
            AI-assisted content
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
