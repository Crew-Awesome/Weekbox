import { useRef, useState } from "react";
import type { RefObject } from "react";
import type { FilterMenuOption } from "core/types/filter";
import { useAnchoredMenu } from "components/molecules/useAnchoredMenu";

interface FilterMenuListProps {
  options: FilterMenuOption[];
  selectedId: string | null;
  selectedIds?: string[];
  onSelect: (option: FilterMenuOption) => void;
  anchorRef: RefObject<HTMLElement | null>;
  depth?: number;
  menuAlign?: "start" | "end";
}

function supportsHover(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches
  );
}

function FilterMenuOptionRow({
  option,
  selectedId,
  selectedIds,
  onSelect,
  menuAlign = "end",
}: {
  option: FilterMenuOption;
  selectedId: string | null;
  selectedIds?: string[];
  onSelect: (option: FilterMenuOption) => void;
  menuAlign?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const hasChildren = Boolean(option.children?.length);
  const selected = selectedIds
    ? selectedIds.includes(option.id)
    : selectedId === option.id;

  return (
    <div
      ref={rowRef}
      className="relative"
      onMouseEnter={() => {
        if (hasChildren && supportsHover()) setOpen(true);
      }}
      onMouseLeave={() => {
        if (hasChildren && supportsHover()) setOpen(false);
      }}
    >
      <button
        type="button"
        role="menuitem"
        aria-haspopup={hasChildren ? "menu" : undefined}
        aria-expanded={hasChildren ? open : undefined}
        onClick={() => {
          if (hasChildren) setOpen((current) => !current);
          else onSelect(option);
        }}
        className={`flex w-full items-center justify-between gap-[0.75rem] rounded-[0.25rem] px-[0.75rem] py-[0.5rem] text-left text-[0.8125rem] leading-[1.125rem] tracking-[0.04em] transition-colors duration-150 ${selected ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-topbar)]"}`}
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
            className={`h-[0.75rem] w-[0.75rem] flex-none fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px] transition-transform duration-150 ${menuAlign === "start" ? "rotate-180" : ""} ${open ? "max-sm:-rotate-90" : ""}`}
            viewBox="0 0 12 12"
            aria-hidden="true"
          >
            <path d="M7.5 2.5 4 6l3.5 3.5" />
          </svg>
        )}
      </button>
      {hasChildren && open && option.children && (
        <FilterMenuList
          options={option.children}
          selectedId={selectedId}
          selectedIds={selectedIds}
          onSelect={onSelect}
          anchorRef={rowRef}
          depth={1}
          menuAlign={menuAlign}
        />
      )}
    </div>
  );
}

export function FilterMenuList({
  options,
  selectedId,
  selectedIds,
  onSelect,
  anchorRef,
  depth = 0,
  menuAlign = "end",
}: FilterMenuListProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const menuStyle = useAnchoredMenu({
    open: true,
    anchorRef,
    menuRef,
    align: depth === 0 ? menuAlign : "start",
    side: menuAlign === "start" ? "right" : depth === 0 ? "right" : "left",
    gap: 0,
    mode: depth === 0 ? "dropdown" : "submenu",
  });

  return (
    <div
      ref={menuRef}
      style={menuStyle}
      role="menu"
      className={`z-[100] flex max-h-[calc(100vh-4rem)] min-w-[10.5rem] flex-col gap-[0.125rem] overflow-y-auto border-0 bg-[var(--wb-bg-surface)] p-[0.375rem] ${
        depth === 0
          ? "w-max rounded-b-[0.375rem] rounded-t-none max-sm:min-w-[13.5rem]"
          : "w-[11rem] rounded-[0.25rem]"
      }`}
    >
      {options.map((option) => (
        <FilterMenuOptionRow
          key={option.id}
          option={option}
          selectedId={selectedId}
          selectedIds={selectedIds}
          onSelect={onSelect}
          menuAlign={menuAlign}
        />
      ))}
    </div>
  );
}
