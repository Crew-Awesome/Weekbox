import { invoke } from "@tauri-apps/api/core";
import type { DebugCommandOutput } from "core/types/debug";

export const debugService = {
  runCommand(command: string): Promise<DebugCommandOutput> {
    return invoke("run_debug_command", { command });
  },
};
