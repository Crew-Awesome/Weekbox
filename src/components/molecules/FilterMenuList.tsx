import { useState } from "react";
import type { FilterMenuOption } from "core/types/filter";

interface FilterMenuListProps {
  options: FilterMenuOption[];
  selectedId: string | null;
  selectedIds?: string[];
  onSelect: (option: FilterMenuOption) => void;
  depth?: number;
}

function supportsHover(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches
  );
}

export function FilterMenuList({
  options,
  selectedId,
  selectedIds,
  onSelect,
  depth = 0,
}: FilterMenuListProps) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div
      role="menu"
      className={`flex flex-col gap-[0.125rem] p-[0.375rem] border-0 ${
        depth === 0
          ? "absolute top-full right-0 z-[100] min-w-[10.5rem] w-max max-sm:min-w-[13.5rem] max-sm:max-w-[calc(100vw-1rem)] max-sm:max-h-[70vh] max-sm:overflow-y-auto rounded-tl-[0.375rem] rounded-b-[0.375rem] rounded-tr-none bg-[var(--wb-bg-surface)] max-sm:shadow-[0_0.5rem_1.5rem_rgba(0,0,0,0.45)]"
          : "sm:absolute sm:top-0 sm:right-full sm:w-max sm:min-w-[10.5rem] sm:bg-[var(--wb-bg-surface)] sm:rounded-[0.375rem] max-sm:w-full max-sm:mt-[0.125rem] max-sm:pl-[0.5rem] max-sm:pr-[0.125rem] max-sm:py-[0.25rem] max-sm:rounded-[0.25rem] max-sm:bg-[var(--wb-bg-control)] z-[110]"
      }`}
    >
      {options.map((option) => {
        const hasChildren = Boolean(
          option.children && option.children.length > 0,
        );
        const isOpen = openId === option.id;
        const isSelected = selectedIds
          ? selectedIds.includes(option.id)
          : selectedId === option.id;

        return (
          <div
            key={option.id}
            className="relative"
            onMouseEnter={() => {
              if (hasChildren && supportsHover()) setOpenId(option.id);
            }}
            onMouseLeave={() => {
              if (hasChildren && supportsHover()) setOpenId(null);
            }}
          >
            <button
              type="button"
              role="menuitem"
              aria-haspopup={hasChildren ? "menu" : undefined}
              aria-expanded={hasChildren ? isOpen : undefined}
              onClick={() => {
                if (hasChildren) {
                  setOpenId(isOpen ? null : option.id);
                } else {
                  onSelect(option);
                }
              }}
              className={`flex items-center justify-between gap-[0.75rem] w-full px-[0.75rem] py-[0.5rem] border-0 rounded-[0.25rem] bg-transparent cursor-pointer text-left text-[0.8125rem] leading-[1.125rem] font-normal tracking-[0.04em] whitespace-nowrap transition-colors duration-150 ${
                isSelected
                  ? "text-[var(--wb-accent)] bg-[var(--wb-bg-surface-active)]"
                  : "text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-topbar)]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-[0.5rem] leading-normal">
                {option.icon && (
                  <img
                    src={option.icon}
                    alt=""
                    aria-hidden="true"
                    className="h-[1rem] w-[1rem] flex-none object-contain"
                  />
                )}
                <span className="whitespace-nowrap uppercase max-sm:whitespace-normal">
                  {option.label}
                </span>
              </span>
              {hasChildren && (
                <svg
                  className={`flex-none w-[0.75rem] h-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px] transition-transform duration-150 ${
                    isOpen ? "max-sm:-rotate-90" : ""
                  }`}
                  viewBox="0 0 12 12"
                  aria-hidden="true"
                >
                  <path d="M7.5 2.5 4 6l3.5 3.5" />
                </svg>
              )}
            </button>

            {hasChildren && isOpen && option.children && (
              <FilterMenuList
                options={option.children}
                selectedId={selectedId}
                selectedIds={selectedIds}
                onSelect={onSelect}
                depth={depth + 1}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
