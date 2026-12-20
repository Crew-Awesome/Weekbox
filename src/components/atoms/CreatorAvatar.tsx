import { useState } from "react";

interface CreatorAvatarProps {
  src?: string;
  className: string;
}

export function CreatorAvatar({ src, className }: CreatorAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);

  if (src && !imageFailed) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        aria-hidden="true"
        className={`${className} rounded-full object-cover ring-1 ring-black/80 drop-shadow-[0_0_1px_#000]`}
        onError={() => setImageFailed(true)}
      />
    );
  }

  return (
    <svg
      className={`${className} fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6px] drop-shadow-[0_0_1px_#000]`}
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <circle cx="8" cy="5.5" r="2.75" />
      <path d="M3 13.5c0-2.5 2.2-4 5-4s5 1.5 5 4" />
    </svg>
  );
}
