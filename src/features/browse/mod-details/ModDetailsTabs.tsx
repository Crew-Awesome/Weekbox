import { useTranslation } from "react-i18next";

export type ModDetailsTab = "overview" | "credits";

const MOD_DETAILS_TABS: readonly ModDetailsTab[] = ["overview", "credits"];

interface ModDetailsTabsProps {
  activeTab: ModDetailsTab;
  onTabChange: (tab: ModDetailsTab) => void;
  compact?: boolean;
}

export function ModDetailsTabs({
  activeTab,
  onTabChange,
  compact = false,
}: ModDetailsTabsProps) {
  const { t } = useTranslation();
  return (
    <div
      className={
        compact
          ? "flex min-w-0 flex-1 items-center justify-end gap-[0.5rem]"
          : "mb-[0.875rem] flex h-[2.75rem] items-stretch gap-[1.25rem]"
      }
      role="tablist"
      aria-label={t("nav.modDetailSections")}
    >
      {MOD_DETAILS_TABS.map((tab) => {
        const selected = activeTab === tab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onTabChange(tab)}
            className={`border-0 border-b-2 bg-transparent uppercase tracking-[0.05em] whitespace-nowrap transition-colors ${
              compact
                ? "px-[0.5rem] py-[0.35rem] text-[0.75rem] leading-none"
                : "px-[0.25rem] text-[0.8125rem]"
            } ${
              selected
                ? "border-[var(--wb-accent)] text-[var(--wb-accent)]"
                : "border-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
            }`}
          >
            {t(`browse.ui.${tab}`)}
          </button>
        );
      })}
    </div>
  );
}
