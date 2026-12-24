import { useTranslation } from "react-i18next";

interface HamburgerButtonProps {
  open: boolean;
  onClick: () => void;
}

export function HamburgerButton({ open, onClick }: HamburgerButtonProps) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-label={t("nav.openNavigation")}
      aria-expanded={open}
      onClick={onClick}
      className="wb-no-drag grid flex-none w-[2.5rem] h-[2.5rem] place-items-center rounded-[0.375rem] border-0 bg-transparent p-0 text-[var(--wb-text-topbar)] hover:bg-[var(--wb-bg-control)] cursor-pointer transition-colors duration-150"
    >
      <svg
        className="block w-[1.375rem] h-[1.375rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px]"
        viewBox="0 0 20 20"
        aria-hidden="true"
      >
        <path d="M3 5.5h14M3 10h14M3 14.5h14" />
      </svg>
    </button>
  );
}
