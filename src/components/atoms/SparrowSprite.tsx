import { memo, useEffect, useRef, useState } from "react";
import { parseSparrowXml } from "core/utils/sparrowParser";

type SparrowFrame = ReturnType<typeof parseSparrowXml>[number];

interface SparrowSpriteProps {
  xml: string;
  image: string;
  prefix?: string;
  fps?: number;
  flipX?: boolean;
  heightRem?: number;
}

const framesCache = new Map<string, SparrowFrame[]>();
const sheetSizeCache = new Map<string, { w: number; h: number }>();
const sheetLoadPromises = new Map<string, Promise<{ w: number; h: number }>>();

function getCachedFrames(xml: string, prefix?: string): SparrowFrame[] {
  const key = `${prefix ?? ""}\0${xml}`;
  const cached = framesCache.get(key);
  if (cached) return cached;
  const parsed = parseSparrowXml(xml, prefix);
  framesCache.set(key, parsed);
  return parsed;
}

function loadSheetSize(image: string): Promise<{ w: number; h: number }> {
  const cached = sheetSizeCache.get(image);
  if (cached) return Promise.resolve(cached);
  const existing = sheetLoadPromises.get(image);
  if (existing) return existing;

  const promise = new Promise<{ w: number; h: number }>((resolve) => {
    const loader = new Image();
    loader.onload = () => {
      const size = { w: loader.naturalWidth, h: loader.naturalHeight };
      sheetSizeCache.set(image, size);
      resolve(size);
    };
    loader.onerror = () => resolve({ w: 0, h: 0 });
    loader.src = image;
  });
  sheetLoadPromises.set(image, promise);
  return promise;
}

export const SparrowSprite = memo(function SparrowSprite({
  xml,
  image,
  prefix,
  fps = 24,
  flipX = false,
  heightRem = 2.75,
}: SparrowSpriteProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const frameIndexRef = useRef(0);
  const [inView, setInView] = useState(true);
  const [sheetSize, setSheetSize] = useState<{ w: number; h: number } | null>(
    () => sheetSizeCache.get(image) ?? null,
  );
  const frames = getCachedFrames(xml, prefix);

  useEffect(() => {
    if (sheetSize && sheetSize.w > 0) return;
    let active = true;
    void loadSheetSize(image).then((size) => {
      if (active && size.w > 0) setSheetSize(size);
    });
    return () => {
      active = false;
    };
  }, [image, sheetSize]);

  useEffect(() => {
    const el = spanRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [sheetSize]);

  useEffect(() => {
    const el = spanRef.current;
    if (!el || !sheetSize || frames.length === 0) return;

    const applyFrame = (index: number) => {
      const frame = frames[index % frames.length];
      if (!frame) return;
      const scale = heightRem / frame.height;
      el.style.width = `${frame.width * scale}rem`;
      el.style.height = `${heightRem}rem`;
      el.style.backgroundSize = `${sheetSize.w * scale}rem ${sheetSize.h * scale}rem`;
      el.style.backgroundPosition = `${-frame.x * scale}rem ${-frame.y * scale}rem`;
    };

    applyFrame(frameIndexRef.current);
    if (frames.length <= 1 || !inView) return;

    const intervalMs = Math.max(33, Math.round(1000 / fps));
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      frameIndexRef.current = (frameIndexRef.current + 1) % frames.length;
      applyFrame(frameIndexRef.current);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [frames, fps, heightRem, sheetSize, inView]);

  const initialFrame = frames[0];
  if (!initialFrame || !sheetSize) return null;

  const scale = heightRem / initialFrame.height;

  return (
    <span
      ref={spanRef}
      aria-hidden="true"
      className="block flex-none pointer-events-none select-none"
      style={{
        width: `${initialFrame.width * scale}rem`,
        height: `${heightRem}rem`,
        backgroundImage: `url(${image})`,
        backgroundRepeat: "no-repeat",
        backgroundSize: `${sheetSize.w * scale}rem ${sheetSize.h * scale}rem`,
        backgroundPosition: `${-initialFrame.x * scale}rem ${-initialFrame.y * scale}rem`,
        transform: flipX ? "scaleX(-1)" : undefined,
      }}
    />
  );
});
