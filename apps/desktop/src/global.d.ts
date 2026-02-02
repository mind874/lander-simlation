export {};

declare global {
  interface Window {
    lander?: {
      version: string;
      getBackendStatus?: () => Promise<{ ready: boolean; url: string | null; error?: string | null }>;
      restartBackend?: () => Promise<{ ready: boolean; url: string | null; error?: string | null }>;
      saveProject?: (payload: unknown) => Promise<{ canceled: boolean; path?: string }>;
      loadProject?: () => Promise<{ canceled: boolean; payload?: unknown }>;
    };
  }
}
