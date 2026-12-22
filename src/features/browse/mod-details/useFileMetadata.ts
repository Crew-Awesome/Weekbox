import { useEffect, useState } from "react";
import {
  getGameBananaPublicFileMetadata,
  type GameBananaAlternateFileSource,
  type GameBananaPublicFileMetadata,
} from "core/native/gamebanana/modProfile";

export function canCheckExternalDownload(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      !["mega.nz", "mega.co.nz"].includes(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

export function useFileMetadata(
  sources: GameBananaAlternateFileSource[],
): Record<string, GameBananaPublicFileMetadata | null> {
  const [sourceMetadata, setSourceMetadata] = useState<
    Record<string, GameBananaPublicFileMetadata | null>
  >({});

  useEffect(() => {
    let active = true;
    for (const source of sources) {
      void getGameBananaPublicFileMetadata(source.url).then((result) => {
        if (active) {
          setSourceMetadata((current) => ({
            ...current,
            [source.url]: result ?? null,
          }));
        }
      });
    }
    return () => {
      active = false;
    };
  }, [sources]);

  return sourceMetadata;
}
