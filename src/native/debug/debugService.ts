import { invoke } from "@tauri-apps/api/core";
import type { DebugCommandOutput } from "core/types/debug";

export const debugService = {
  openWindow(): Promise<void> {
    return invoke("open_debug_window");
  },

  runCommand(command: string): Promise<DebugCommandOutput> {
    return invoke("run_debug_command", { command });
  },
};
