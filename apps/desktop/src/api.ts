const DEFAULT_BACKEND_URL = 'http://127.0.0.1:8000';

let cachedBackendUrl: string | null = null;
let backendUrlPromise: Promise<string> | null = null;

const resolveBackendUrl = async (): Promise<string> => {
  if (cachedBackendUrl) return cachedBackendUrl;
  if (backendUrlPromise) return backendUrlPromise;

  backendUrlPromise = (async () => {
    if (typeof window !== 'undefined' && window.lander?.getBackendStatus) {
      let lastStatus: { url: string | null; error?: string | null } | null = null;
      for (let attempt = 0; attempt < 10; attempt += 1) {
        try {
          const status = await window.lander.getBackendStatus();
          lastStatus = status;
          if (status?.url) {
            cachedBackendUrl = status.url;
            return status.url;
          }
        } catch {
          // ignore and retry
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      if (lastStatus?.error) {
        throw new Error(lastStatus.error);
      }
      throw new Error('Backend not ready yet');
    }
    const envUrl = import.meta.env.VITE_BACKEND_URL ?? DEFAULT_BACKEND_URL;
    cachedBackendUrl = envUrl;
    return envUrl;
  })();

  return backendUrlPromise;
};

export async function getJSON<T>(path: string): Promise<T> {
  const backendUrl = await resolveBackendUrl();
  const response = await fetch(`${backendUrl}${path}`);
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function postJSON<T>(path: string, payload: unknown): Promise<T> {
  const backendUrl = await resolveBackendUrl();
  const response = await fetch(`${backendUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}
