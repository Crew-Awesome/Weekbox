import { useEffect, useRef, useState } from "react";
import type { FilterMenuOption } from "core/types/filter";
import { FilterButton } from "components/atoms/FilterButton";
import { FilterMenuList } from "components/molecules/FilterMenuList";

interface FilterDropdownProps {
  options: FilterMenuOption[];
  selectedId: string | null;
  onSelect: (option: FilterMenuOption) => void;
}

export function FilterDropdown({
  options,
  selectedId,
  onSelect,
}: FilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative flex-none ml-auto">
      <FilterButton open={open} onClick={() => setOpen((prev) => !prev)} />
      {open && (
        <FilterMenuList
          options={options}
          selectedId={selectedId}
          onSelect={(option) => {
            onSelect(option);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
