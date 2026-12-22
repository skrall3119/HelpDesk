import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, createApi, json } from "./api";
import type { User } from "./tickets";
import { ErrorNotice } from "./ui";
import { Login } from "./Login";
import { Workspace } from "./Workspace";
import type { Session } from "./session";
import {
    clearSession,
    readSession,
    saveSession,
    readOwnerTenant,
    readOwnerUser,
    saveOwnerUser,
    saveOwnerTenant,
} from "./session";
import { PasswordRecovery, readRecoveryLink } from "./PasswordRecovery";
import { TenantSwitcher } from "./TenantSwitcher";

export default function App() {
    const [selectedTenant, setSelectedTenant] = useState(readOwnerTenant);
    const [selectedUser, setSelectedUser] = useState(readOwnerUser);
    const [switching, setSwitching] = useState(false);
    const switchRequest = useRef<AbortController | null>(null);
    const [session, setSession] = useState<Session | null>(null),
        [authMessage, setAuthMessage] = useState("");
    const [cached, setCached] = useState(readSession),
        [restoreError, setRestoreError] = useState<unknown>(null),
        [attempt, setAttempt] = useState(0);
    const [storageNotice, setStorageNotice] = useState("");
    const [recoveryLink, setRecoveryLink] = useState(readRecoveryLink);
    const [recovering, setRecovering] = useState(() =>
        Boolean(readRecoveryLink()),
    );
    useEffect(() => {
        if (recoveryLink)
            window.history.replaceState(
                {},
                "",
                window.location.pathname + window.location.search,
            );
    }, [recoveryLink]);
    const expire = useCallback(() => {
        switchRequest.current?.abort();
        setSwitching(false);
        setSelectedTenant("");
        setSelectedUser("");
        clearSession();
        window.history.replaceState({}, "", window.location.pathname);
        setCached(null);
        setSession(null);
        setAuthMessage("Your session ended. Please sign in again.");
    }, []);
    const api = useMemo(
        () =>
            createApi(
                session?.token || "",
                expire,
                selectedTenant,
                selectedUser,
            ),
        [session?.token, expire, selectedTenant, selectedUser],
    );
    const ownerApi = useMemo(
        () => createApi(session?.token || "", expire),
        [session?.token, expire],
    );
    const [logoutError, setLogoutError] = useState<unknown>(null),
        [loggingOut, setLoggingOut] = useState(false);
    useEffect(() => {
        if (!cached || recovering) return;
        if (Date.parse(cached.expiresAt) <= Date.now()) {
            expire();
            return;
        }
        const controller = new AbortController();
        const restoreApi = createApi(
            cached.token,
            () => {},
            selectedTenant,
            selectedUser,
        );
        setRestoreError(null);
        void Promise.all([
            restoreApi<{ user: User; platform_owner?: boolean }>("/me", {
                signal: controller.signal,
            }),
            restoreApi<{ data: string[] }>("/capabilities", {
                signal: controller.signal,
            }),
        ])
            .then(([me, permissions]) => {
                if (controller.signal.aborted) return;
                if (Date.parse(cached.expiresAt) <= Date.now()) {
                    expire();
                    return;
                }
                setSession({
                    ...cached,
                    user: me.user,
                    owner: me.platform_owner,
                    capabilities: permissions.data,
                });
                setCached(null);
            })
            .catch((error) => {
                if (controller.signal.aborted) return;
                if (error instanceof ApiError && error.status === 401) expire();
                else setRestoreError(error);
            });
        return () => controller.abort();
    }, [cached, attempt, expire, recovering, selectedTenant, selectedUser]);
    async function changeTenant(id: string, userId: string) {
        if (!session || switching) return;
        const controller = new AbortController();
        switchRequest.current = controller;
        setSwitching(true);
        try {
            await ownerApi("/platform/tenant-access", {
                ...json({ tenant_id: id }),
                signal: controller.signal,
            });
            const nextApi = createApi(session.token, expire, id, userId);
            const [me, permissions] = await Promise.all([
                nextApi<{ user: User; platform_owner?: boolean }>("/me", {
                    signal: controller.signal,
                }),
                nextApi<{ data: string[] }>("/capabilities", {
                    signal: controller.signal,
                }),
            ]);
            if (controller.signal.aborted) return;
            window.history.replaceState({}, "", window.location.pathname);
            saveOwnerTenant(id);
            saveOwnerUser(userId);
            setSelectedUser(userId);
            setSelectedTenant(id);
            requestAnimationFrame(() =>
                document
                    .querySelector<HTMLButtonElement>("[data-view-switch]")
                    ?.focus(),
            );
            setSession((current) =>
                current
                    ? {
                          ...current,
                          user: me.user,
                          owner: me.platform_owner,
                          capabilities: permissions.data,
                      }
                    : null,
            );
        } finally {
            if (switchRequest.current === controller) {
                switchRequest.current = null;
                setSwitching(false);
            }
        }
    }
    useEffect(() => {
        if (!session?.expiresAt) return;
        const remaining = Date.parse(session.expiresAt) - Date.now();
        if (remaining <= 0) {
            expire();
            return;
        }
        const timer = window.setTimeout(
            expire,
            Math.min(remaining, 2147483647),
        );
        const check = () => {
            if (Date.parse(session.expiresAt!) <= Date.now()) expire();
        };
        document.addEventListener("visibilitychange", check);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", check);
        };
    }, [session?.expiresAt, expire]);
    if (recovering)
        return (
            <PasswordRecovery
                link={recoveryLink}
                close={() => {
                    setRecovering(false);
                    setRecoveryLink(null);
                }}
                completed={(message) => {
                    clearSession();
                    setSelectedTenant("");
                    setSelectedUser("");
                    setCached(null);
                    setSession(null);
                    setRecovering(false);
                    setRecoveryLink(null);
                    setAuthMessage(message);
                }}
            />
        );
    if (cached)
        return (
            <main className="login">
                <section className="panel">
                    <h1>CaseLantern</h1>
                    <ErrorNotice error={restoreError} />
                    {restoreError ? (
                        <>
                            <button onClick={() => setAttempt((n) => n + 1)}>
                                Retry session check
                            </button>
                            {selectedTenant && (
                                <button
                                    onClick={() => {
                                        saveOwnerTenant("");
                                        saveOwnerUser("");
                                        setSelectedTenant("");
                                        setSelectedUser("");
                                    }}
                                >
                                    Return to home tenant
                                </button>
                            )}
                        </>
                    ) : (
                        <p role="status">Checking your session…</p>
                    )}
                </section>
            </main>
        );
    if (!session)
        return (
            <Login
                forgot={() => {
                    setRecoveryLink(null);
                    setRecovering(true);
                }}
                message={authMessage}
                onLogin={(next) => {
                    setSelectedTenant("");
                    setSelectedUser("");
                    setStorageNotice(
                        saveSession(next.token, next.expiresAt)
                            ? ""
                            : "Login could not be saved in this tab. Refreshing will require signing in again.",
                    );
                    setLogoutError(null);
                    setSession(next);
                }}
            />
        );
    return (
        <>
            <ErrorNotice error={logoutError} />
            {storageNotice && (
                <p role="status" className="notice">
                    {storageNotice}
                </p>
            )}
            <Workspace
                key={`${selectedTenant || "home"}:${selectedUser}`}
                switching={switching}
                tenantSwitcher={
                    session.owner ||
                    session.capabilities.includes("platform.tenants.switch") ? (
                        <TenantSwitcher
                            api={ownerApi}
                            tenant={selectedTenant}
                            user={selectedUser}
                            userName={session.user.name}
                            busy={switching}
                            change={changeTenant}
                        />
                    ) : undefined
                }
                api={api}
                user={session.user}
                capabilities={session.capabilities}
                loggingOut={loggingOut}
                accountChanged={() => {
                    void Promise.all([
                        api<{ user: User; platform_owner?: boolean }>("/me"),
                        api<{ data: string[] }>("/capabilities"),
                    ])
                        .then(([me, permissions]) =>
                            setSession((current) =>
                                current && current.user.id === session.user.id
                                    ? {
                                          ...current,
                                          user: me.user,
                                          owner: me.platform_owner,
                                          capabilities: permissions.data,
                                      }
                                    : current,
                            ),
                        )
                        .catch(() => expire());
                }}
                logout={async () => {
                    setLoggingOut(true);
                    setLogoutError(null);
                    try {
                        await api("/logout", { method: "POST" });
                        clearSession();
                        window.history.replaceState(
                            {},
                            "",
                            window.location.pathname,
                        );
                        setSelectedTenant("");
                        setSelectedUser("");
                        setSession(null);
                        setAuthMessage("Signed out.");
                    } catch (e) {
                        setLogoutError(e);
                    } finally {
                        setLoggingOut(false);
                    }
                }}
            />
        </>
    );
}
