import { getCurrentWindow } from "@tauri-apps/api/window";
import type { WindowAction } from "core/types/window";

function safeWindow() {
  try {
    return getCurrentWindow();
  } catch {
    return null;
  }
}

export const windowService = {
  async isMaximized(): Promise<boolean> {
    const win = safeWindow();
    if (!win) return false;
    return win.isMaximized();
  },

  async runAction(action: WindowAction): Promise<void> {
    const win = safeWindow();
    if (!win) return;

    if (action === "minimize") {
      await win.minimize();
    } else if (action === "maximize") {
      await win.toggleMaximize();
    } else if (action === "close") {
      await win.close();
    }
  },

  async startDrag(): Promise<void> {
    const win = safeWindow();
    if (!win) return;
    await win.startDragging();
  },
};
