import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EngineFamily } from "core/native/engines/engineService";
import { engineIcon } from "features/library/engines/engineIcons";
import { formatLocalizedDate, formatLocalizedNumber } from "core/i18n";

export function formatSize(size: number) {
  if (!size) return "Size unavailable";
  const units = ["B", "KB", "MB", "GB"];
  let value = size;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${formatLocalizedNumber(value >= 100 || unit === 0 ? Math.round(value) : Number(value.toFixed(1)))} ${units[unit]}`;
}

export function dateLabel(value?: string) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Date unavailable"
    : formatLocalizedDate(date, { dateStyle: "medium" });
}

export function buttonClass(subtle = false) {
  return `rounded-[0.375rem] px-[0.75rem] py-[0.5rem] text-[0.8125rem] transition-colors ${subtle ? "bg-transparent text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]" : "bg-[var(--wb-accent)] text-[var(--wb-bg-app)] hover:opacity-85"}`;
}

export function EngineIcon({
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
      aria-label={name}
      className={`${size} flex-none object-contain`}
    />
  );
}

function useDropdownDismiss(open: boolean, onClose: () => void) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  return containerRef;
}

export function ThemedChoice({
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
  const containerRef = useDropdownDismiss(open, () => setOpen(false));
  const selected = options.find((item) => item.value === value)?.label ?? value;
  return (
    <div
      ref={containerRef}
      className="relative flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]"
    >
      <span>{label}</span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`flex items-center justify-between gap-[0.75rem] px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors ${
          open
            ? "rounded-t-[0.375rem] rounded-b-none bg-[var(--wb-bg-surface-hover)]"
            : "rounded-[0.375rem] bg-[var(--wb-bg-surface)] hover:bg-[var(--wb-bg-surface-hover)]"
        }`}
      >
        <span className="truncate">{selected}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="wb-mobile-hide-y-scrollbar absolute top-full left-0 right-0 z-30 mt-0 flex max-h-[14rem] flex-col overflow-y-auto rounded-t-none rounded-b-[0.375rem] bg-[var(--wb-bg-surface-hover)] p-[0.25rem]"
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

export function EngineFamilyPicker({
  families,
  value,
  onChange,
}: {
  families: EngineFamily[];
  value: EngineFamily;
  onChange: (family: EngineFamily) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useDropdownDismiss(open, () => setOpen(false));
  return (
    <div
      ref={containerRef}
      className="relative flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]"
    >
      <span>{t("engines.familyLabel")}</span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`flex min-h-[2.5rem] items-center gap-[0.625rem] px-[0.625rem] text-left text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors ${
          open
            ? "rounded-t-[0.375rem] rounded-b-none bg-[var(--wb-bg-surface-hover)]"
            : "rounded-[0.375rem] bg-[var(--wb-bg-surface)] hover:bg-[var(--wb-bg-surface-hover)]"
        }`}
      >
        <EngineIcon
          src={engineIcon(value.icon)}
          name={value.name}
          size="h-6 w-6"
        />
        <span className="min-w-0 flex-1 truncate">{value.name}</span>
        <span aria-hidden="true" className="text-[var(--wb-text-muted)]">
          ▾
        </span>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={t("engines.familyLabel")}
          className="wb-mobile-hide-y-scrollbar absolute top-full left-0 right-0 z-40 mt-0 flex max-h-[14rem] flex-col overflow-y-auto rounded-t-none rounded-b-[0.375rem] bg-[var(--wb-bg-surface-hover)] p-[0.25rem]"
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
              <EngineIcon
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
