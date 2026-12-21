import { useState } from "react";
import type { FilterMenuOption } from "core/types/filter";

interface FilterMenuListProps {
  options: FilterMenuOption[];
  selectedId: string | null;
  selectedIds?: string[];
  onSelect: (option: FilterMenuOption) => void;
  depth?: number;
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
      className={`flex flex-col gap-[0.125rem] min-w-[10.5rem] w-max p-[0.375rem] border-0 bg-[var(--wb-bg-surface)] ${
        depth === 0
          ? "absolute top-full right-0 rounded-tl-[0.375rem] rounded-b-[0.375rem] rounded-tr-none z-[100]"
          : "sm:absolute sm:top-0 sm:right-full rounded-[0.375rem] max-sm:mt-[0.125rem] max-sm:ml-[0.5rem] z-[110]"
      }`}
    >
      {options.map((option) => {
        const hasChildren = Boolean(option.children && option.children.length > 0);
        const isOpen = openId === option.id;
        const isSelected = selectedIds
          ? selectedIds.includes(option.id)
          : selectedId === option.id;

        return (
          <div
            key={option.id}
            className="relative"
            onMouseEnter={() => {
              if (hasChildren) setOpenId(option.id);
            }}
            onMouseLeave={() => {
              if (hasChildren) setOpenId(null);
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
                <span className="whitespace-nowrap uppercase">{option.label}</span>
              </span>
              {hasChildren && (
                <svg
                  className="flex-none w-[0.75rem] h-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px]"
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
