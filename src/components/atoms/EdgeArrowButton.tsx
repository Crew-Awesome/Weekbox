interface EdgeArrowButtonProps {
  direction: "left" | "right";
  onClick: () => void;
}

export function EdgeArrowButton({ direction, onClick }: EdgeArrowButtonProps) {
  const isLeft = direction === "left";

  return (
    <button
      type="button"
      aria-label={isLeft ? "Scroll left" : "Scroll right"}
      onClick={onClick}
      className="flex flex-none items-center justify-center w-[2rem] self-stretch border-0 bg-transparent p-0 text-[var(--wb-text-muted)] hover:text-[var(--wb-accent)] cursor-pointer transition-colors duration-150"
    >
      <svg
        className="block w-[1.5rem] h-[2.5rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6px]"
        viewBox="0 0 14 24"
        aria-hidden="true"
      >
        {isLeft ? (
          <path d="M10 3 3 12l7 9" />
        ) : (
          <path d="m4 3 7 9-7 9" />
        )}
      </svg>
    </button>
  );
}
