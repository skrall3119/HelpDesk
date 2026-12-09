export const sessionKey = "caselantern.session.v1";
export type CachedSession = { token: string; expiresAt: string };

export function clearSession() {
    try {
        window.sessionStorage.removeItem(sessionKey);
    } catch {
        /* Storage may be disabled. */
    }
}

export function readSession(): CachedSession | null {
    try {
        const raw = window.sessionStorage.getItem(sessionKey);
        if (!raw) return null;
        const value = JSON.parse(raw);
        if (
            typeof value?.token !== "string" ||
            !value.token ||
            value.token.length > 4096 ||
            typeof value.expiresAt !== "string" ||
            !Number.isFinite(Date.parse(value.expiresAt)) ||
            Date.parse(value.expiresAt) <= Date.now()
        ) {
            clearSession();
            return null;
        }
        return { token: value.token, expiresAt: value.expiresAt };
    } catch {
        clearSession();
        return null;
    }
}

export function saveSession(
    token: string,
    expiresAt: string | undefined,
): boolean {
    clearSession();
    if (
        !expiresAt ||
        !Number.isFinite(Date.parse(expiresAt)) ||
        Date.parse(expiresAt) <= Date.now()
    )
        return false;
    try {
        // Never cache passwords, identity, capabilities or business data.
        window.sessionStorage.setItem(
            sessionKey,
            JSON.stringify({ token, expiresAt }),
        );
        return true;
    } catch {
        return false;
    }
}
