import type { CarouselCardItem } from "core/types/carousel";
import { MediaCard } from "components/atoms/MediaCard";

interface CollectionCardProps {
  item: CarouselCardItem;
  onSelect: (item: CarouselCardItem) => void;
}

export function CollectionCard({ item, onSelect }: CollectionCardProps) {
  return (
    <div className="relative pt-[1rem]">
      <div
        className="absolute top-0 left-1/2 z-0 aspect-video w-[92%] -translate-x-1/2 rounded-[0.5rem] bg-[var(--wb-bg-surface-hover)]"
        aria-hidden="true"
      />
      <div className="relative z-10">
        <MediaCard item={item} layout="grid" onSelect={onSelect} />
      </div>
    </div>
  );
}
