import { API_URL } from './config';
import { AuthUser } from '@/types/chat';

const USER_CACHE_KEY = 'cs425_auth_user';
export const LOGOUT_SYNC_KEY = 'cs425_logout_event';

export function getCachedUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function saveCachedUser(user: AuthUser): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage errors
  }
}

export function clearCachedUser(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const rawMsg = (data as { message?: string | string[] })?.message;
    const message = Array.isArray(rawMsg)
      ? rawMsg.join(', ')
      : rawMsg || `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return data as T;
}

export async function logoutUser(): Promise<void> {
  try {
    await fetch(`${API_URL}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    // Proceed with local cleanup even if server is unreachable
  } finally {
    clearCachedUser();
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LOGOUT_SYNC_KEY, String(Date.now()));
      } catch {
        // Ignore storage errors
      }
      window.location.replace('/login');
    }
  }
}
