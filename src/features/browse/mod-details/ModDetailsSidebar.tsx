import type { GameBananaModProfile } from "core/native/gamebanana/modProfile";
import {
  formatUpdated,
  openExternalLink,
} from "features/browse/mod-details/modDetailsUtils";

interface ModDetailsSidebarProps {
  profile: GameBananaModProfile;
  onOpenFilePicker: () => void;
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
  onOpenFilePicker,
}: ModDetailsSidebarProps) {
  const details = [
    ["Version", profile.version || "Not specified"],
    ["Category", profile.category],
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

      <div className="mt-[1.125rem] grid grid-cols-3 border-b border-dotted border-[var(--wb-border-subtle)] pb-[1rem]">
        <Stat label="Downloads" value={profile.downloadCount} />
        <Stat label="Likes" value={profile.likeCount} />
        <Stat label="Comments" value={profile.commentCount} />
      </div>

      <dl className="mt-[0.75rem] grid grid-cols-2 gap-[0.5rem] text-[0.8125rem]">
        {details.map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.625rem] py-[0.5rem]"
          >
            <dt className="text-[0.625rem] uppercase tracking-[0.05em] text-[var(--wb-text-muted)]">
              {label}
            </dt>
            <dd className="m-0 mt-[0.125rem] break-words text-[var(--wb-text-dropdown)]">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      {profile.credits.length > 0 && (
        <section
          aria-label="Credits"
          className="mt-[1rem] border-t border-dotted border-[var(--wb-border-subtle)] pt-[0.875rem]"
        >
          <h2 className="mb-[0.625rem] text-[0.6875rem] uppercase tracking-[0.05em] text-[var(--wb-text-muted)]">
            Credits
          </h2>
          <div className="flex flex-col gap-[0.875rem]">
            {profile.credits.map((group, index) => (
              <div key={`${group.group}-${index}`}>
                <h3 className="mb-[0.5rem] text-[0.6875rem] uppercase tracking-[0.05em] text-[var(--wb-accent)]">
                  {group.group}
                </h3>
                <div className="flex flex-col gap-[0.5rem]">
                  {group.members.map((member, memberIndex) => (
                    <div
                      key={`${member.name}-${memberIndex}`}
                      className="flex min-w-0 items-start gap-[0.5rem]"
                    >
                      {member.avatarUrl ? (
                        <img
                          src={member.avatarUrl}
                          alt=""
                          loading="lazy"
                          className="h-[34px] w-[34px] flex-none rounded-[0.25rem] object-cover"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="grid h-[34px] w-[34px] flex-none place-items-center rounded-[0.25rem] bg-[var(--wb-bg-control)] text-[0.7rem] text-[var(--wb-text-muted)]"
                        >
                          {member.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        {member.profileUrl ? (
                          <a
                            href={member.profileUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(event) =>
                              openExternalLink(event, member.profileUrl!)
                            }
                            className="block truncate text-[0.8125rem] text-[var(--wb-text-topbar)] underline-offset-2 hover:text-[var(--wb-accent)] hover:underline"
                          >
                            {member.name}
                          </a>
                        ) : (
                          <span className="block truncate text-[0.8125rem] text-[var(--wb-text-topbar)]">
                            {member.name}
                          </span>
                        )}
                        {member.contribution && (
                          <p className="wb-font-inconsolata mt-[0.0625rem] text-[0.6875rem] leading-[1.3] text-[var(--wb-text-muted)]">
                            {member.contribution}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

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
