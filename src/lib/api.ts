import type { AuthStatus, AuthUser, BootstrapPayload, UserRole } from '../types';

// Session token held strictly in JS memory (never localStorage or sessionStorage)
let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export interface ExtendedAuthStatus extends AuthStatus {
  staffDirectory: { id: string; name: string; role: 'staff' | 'driver'; email: string }[];
  clientSites: { id: string; name: string; clientName: string; clientEmail: string }[];
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore non-json error
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function fetchPublicMapsConfig(): Promise<string> {
  const envKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (envKey) return envKey;
  try {
    const res = await fetch('/api/public-config');
    if (!res.ok) return '';
    const data = (await res.json()) as { mapsApiKey?: string };
    return data.mapsApiKey || '';
  } catch {
    return '';
  }
}

export async function fetchAuthStatus(): Promise<ExtendedAuthStatus> {
  return apiRequest<ExtendedAuthStatus>('/api/auth/status');
}

export async function claimAdminAccount(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function registerPortalAccount(payload: {
  name: string;
  email: string;
  password: string;
  role: Exclude<UserRole, 'admin'>;
  linkedProfileId?: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  return apiRequest<BootstrapPayload>('/api/bootstrap');
}

export async function downloadEncryptedDocument(id: string, fileName: string): Promise<void> {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(`/api/documents/${encodeURIComponent(id)}/download`, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to decrypt document.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function subscribeLiveEvents(
  onEvent: (event: string, data: unknown) => void
): () => void {
  const controller = new AbortController();

  (async () => {
    if (!memoryToken) return;
    try {
      const res = await fetch('/api/events', {
        headers: { Authorization: `Bearer ${memoryToken}` },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) return;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';

        for (const chunk of chunks) {
          const lines = chunk.split('\n');
          let evt = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event:')) evt = line.slice(6).trim();
            if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (dataStr) {
            try {
              onEvent(evt, JSON.parse(dataStr));
            } catch {
              // ignore malformed event payload
            }
          }
        }
      }
    } catch {
      // Aborted or disconnected
    }
  })();

  return () => controller.abort();
}
