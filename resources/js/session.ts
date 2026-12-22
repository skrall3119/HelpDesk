import type { User } from "./tickets";

export type Session = {
    token: string;
    user: User;
    capabilities: string[];
    expiresAt?: string;
    owner?: boolean;
};

export const sessionKey = "caselantern.session.v1";
const tenantKey = "caselantern.owner-tenant.v1";
export function readOwnerTenant(): string {
    try {
        const value = window.sessionStorage.getItem(tenantKey) || "";
        return /^[1-9][0-9]{0,18}$/.test(value) ? value : "";
    } catch {
        return "";
    }
}
export function saveOwnerTenant(id: string): void {
    try {
        if (id) window.sessionStorage.setItem(tenantKey, id);
        else window.sessionStorage.removeItem(tenantKey);
    } catch {
        /* In-memory switching still works if browser storage is disabled. */
    }
}
const userKey = "caselantern.owner-user.v1";
export function readOwnerUser(): string {
    try {
        const value = window.sessionStorage.getItem(userKey) || "";
        return /^[1-9][0-9]{0,18}$/.test(value) ? value : "";
    } catch {
        return "";
    }
}
export function saveOwnerUser(id: string): void {
    try {
        if (id) window.sessionStorage.setItem(userKey, id);
        else window.sessionStorage.removeItem(userKey);
    } catch {
        /* In-memory switching still works if browser storage is disabled. */
    }
}
export type CachedSession = { token: string; expiresAt: string };

export function clearSession() {
    try {
        window.sessionStorage.removeItem(sessionKey);
        window.sessionStorage.removeItem(tenantKey);
        window.sessionStorage.removeItem(userKey);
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
