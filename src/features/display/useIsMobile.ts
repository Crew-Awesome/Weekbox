import { useEffect, useState } from "react";
import { detectMobile, subscribeMobile } from "core/native/display/device";

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(detectMobile);

  useEffect(() => {
    return subscribeMobile(setIsMobile);
  }, []);

  return isMobile;
}
