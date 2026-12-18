export interface DebugCommandOutput {
  ok: boolean;
  lines: string[];
}

declare global {
  interface Window {
    weekboxDebug?: {
      run: (command: string) => Promise<DebugCommandOutput>;
    };
  }
}
