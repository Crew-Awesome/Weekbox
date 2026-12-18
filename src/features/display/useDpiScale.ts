import { useEffect } from "react";
import { dpiService } from "core/native/display/dpiService";

export function useDpiScale() {
  useEffect(() => {
    return dpiService.observe();
  }, []);
}
