import { readStored, removeStored, writeStored } from "@/lib/storage";

export const SESSION_STORAGE_KEY = "oriel.session";
export const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

interface StoredSession {
  token: string;
  expiresAt: number;
}

function readSession(): StoredSession | null {
  const raw = readStored(SESSION_STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    const session = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof session.token !== "string" ||
      typeof session.expiresAt !== "number" ||
      session.expiresAt <= Date.now()
    ) {
      removeStored(SESSION_STORAGE_KEY);
      return null;
    }
    return { token: session.token, expiresAt: session.expiresAt };
  } catch {
    removeStored(SESSION_STORAGE_KEY);
    return null;
  }
}

export function readToken(): string | null {
  return readSession()?.token ?? null;
}

export function rememberToken(token: string): void {
  const session: StoredSession = { token, expiresAt: Date.now() + SESSION_DURATION_MS };
  writeStored(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function forgetToken(): void {
  removeStored(SESSION_STORAGE_KEY);
}
