import arrowSpriteImage from "assets/sprites/arrow/freeplaySelector.webp";
import arrowSpriteXml from "assets/sprites/arrow/freeplaySelector.xml?raw";
import { SparrowSprite } from "components/atoms/SparrowSprite";
import { useTranslation } from "react-i18next";

interface EdgeArrowButtonProps {
  direction: "left" | "right";
  onClick: () => void;
}

export function EdgeArrowButton({ direction, onClick }: EdgeArrowButtonProps) {
  const { t } = useTranslation();
  const isLeft = direction === "left";

  return (
    <button
      type="button"
      aria-label={t(isLeft ? "common.scrollLeft" : "common.scrollRight")}
      onClick={onClick}
      className="group flex flex-none items-center justify-center w-[2.5rem] self-stretch border-0 bg-transparent p-0 cursor-pointer"
    >
      <span className="inline-block origin-center transition-transform duration-100 ease-out group-active:scale-75">
        <SparrowSprite
          xml={arrowSpriteXml}
          image={arrowSpriteImage}
          prefix="arrow pointer loop"
          fps={24}
          flipX={!isLeft}
          heightRem={3.75}
        />
      </span>
    </button>
  );
}
