import { useEffect, useMemo, useState } from "react";
import { parseSparrowXml } from "core/utils/sparrowParser";

interface SparrowSpriteProps {
  xml: string;
  image: string;
  prefix?: string;
  fps?: number;
  flipX?: boolean;
  heightRem?: number;
}

export function SparrowSprite({
  xml,
  image,
  prefix,
  fps = 24,
  flipX = false,
  heightRem = 2.75,
}: SparrowSpriteProps) {
  const frames = useMemo(() => parseSparrowXml(xml, prefix), [xml, prefix]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [sheetSize, setSheetSize] = useState<{ w: number; h: number } | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    const loader = new Image();
    loader.onload = () => {
      if (active) {
        setSheetSize({ w: loader.naturalWidth, h: loader.naturalHeight });
      }
    };
    loader.src = image;

    return () => {
      active = false;
    };
  }, [image]);

  useEffect(() => {
    if (frames.length <= 1) return;

    const intervalMs = Math.max(16, Math.round(1000 / fps));
    const timer = window.setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % frames.length);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [frames.length, fps]);

  const frame = frames[frameIndex % Math.max(1, frames.length)];
  if (!frame || !sheetSize) return null;

  const scale = heightRem / frame.height;
  const widthRem = frame.width * scale;
  const bgWidthRem = sheetSize.w * scale;
  const bgHeightRem = sheetSize.h * scale;
  const posXRem = -frame.x * scale;
  const posYRem = -frame.y * scale;

  return (
    <span
      aria-hidden="true"
      className="block flex-none pointer-events-none select-none"
      style={{
        width: `${widthRem}rem`,
        height: `${heightRem}rem`,
        backgroundImage: `url(${image})`,
        backgroundRepeat: "no-repeat",
        backgroundSize: `${bgWidthRem}rem ${bgHeightRem}rem`,
        backgroundPosition: `${posXRem}rem ${posYRem}rem`,
        transform: flipX ? "scaleX(-1)" : undefined,
      }}
    />
  );
}
