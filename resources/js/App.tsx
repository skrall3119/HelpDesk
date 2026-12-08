import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ApiError, createApi, json } from "./api";
import type { Api } from "./api";
import { Badge, ErrorNotice, Pagination } from "./ui";
import {
    boardStatuses,
    number,
    priorities,
    readQuery,
    statuses,
    ticketQuery,
    time,
} from "./tickets";
import type { Layout, Named, Page, Ticket, User } from "./tickets";
import { TicketDetail } from "./TicketDetail";
import { NewTicket } from "./NewTicket";
import { Clients } from "./Clients";
import { Employees, Settings } from "./Administration";
import { DeletedTickets } from "./TicketManagement";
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
import { TenantWizard } from "./TenantWizard";
import { TenantSwitcher } from "./TenantSwitcher";

type Session = {
    token: string;
    user: User;
    capabilities: string[];
    expiresAt?: string;
    owner?: boolean;
};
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

function Login({
    message,
    onLogin,
    forgot,
}: {
    message: string;
    onLogin: (session: Session) => void;
    forgot: () => void;
}) {
    const [email, setEmail] = useState(""),
        [password, setPassword] = useState(""),
        [error, setError] = useState<unknown>(null),
        [busy, setBusy] = useState(false);
    return (
        <main className="login">
            <section className="panel">
                <div className="brand">
                    <span className="brand-mark">C</span> CaseLantern
                </div>
                <h1>Sign in</h1>
                <p>Sign in on your organization’s subdomain.</p>
                <p role="status">{message}</p>
                <ErrorNotice error={error} />
                {error instanceof ApiError &&
                    Object.entries(error.errors).map(([key, values]) => (
                        <p className="field-error" key={key}>
                            {key}: {values.join(" ")}
                        </p>
                    ))}
                <form
                    onSubmit={async (e) => {
                        e.preventDefault();
                        setBusy(true);
                        setError(null);
                        try {
                            const result = await createApi("")<{
                                access_token: string;
                                expires_at: string;
                                user: User;
                            }>("/login", json({ email, password }));
                            const capabilities = await createApi(
                                result.access_token,
                            )<{ data: string[] }>("/capabilities");
                            setPassword("");
                            onLogin({
                                token: result.access_token,
                                expiresAt: result.expires_at,
                                user: result.user,
                                capabilities: capabilities.data,
                            });
                        } catch (e) {
                            setError(e);
                        } finally {
                            setBusy(false);
                        }
                    }}
                >
                    <label htmlFor="email">Email</label>
                    <input
                        id="email"
                        type="email"
                        autoComplete="username"
                        required
                        maxLength={254}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                    />
                    <label htmlFor="password">Password</label>
                    <input
                        id="password"
                        type="password"
                        autoComplete="current-password"
                        required
                        maxLength={1024}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    <button className="primary" disabled={busy}>
                        {busy ? "Signing in…" : "Sign in"}
                    </button>
                </form>
                <button disabled={busy} onClick={forgot}>
                    Forgot password? (Administrators)
                </button>
                <small>
                    Need account access? Contact your organization’s
                    administrator.
                </small>
            </section>
        </main>
    );
}

function Workspace({
    tenantSwitcher,
    switching,
    api,
    user,
    capabilities,
    logout,
    loggingOut,
    accountChanged,
}: {
    tenantSwitcher?: ReactNode;
    switching: boolean;
    api: Api;
    user: User;
    capabilities: string[];
    logout: () => void;
    loggingOut: boolean;
    accountChanged: () => void;
}) {
    const [params, setParams] = useState(() =>
            readQuery(window.location.search),
        ),
        [queryInput, setQueryInput] = useState(
            () => readQuery(window.location.search).get("q") || "",
        );
    const [result, setResult] = useState<Page<Ticket> | null>(null),
        [error, setError] = useState<unknown>(null),
        [loading, setLoading] = useState(true),
        [revision, setRevision] = useState(0);
    const [people, setPeople] = useState<Record<string, Named>>({
            [user.id]: user,
        }),
        [clients, setClients] = useState<Record<string, Named>>({}),
        [newTicket, setNewTicket] = useState(false);
    const lastOpener = useRef<HTMLElement | null>(null);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const previousQuery = useRef("");
    const area = params.get("area") || "tickets";
    const [newTicketClient, setNewTicketClient] = useState("");
    useEffect(() => {
        if (area !== "tickets")
            document.getElementById(`${area}-content`)?.focus();
    }, [area]);
    const selected = params.get("ticket"),
        layout = (params.get("layout") || "table") as Layout;
    const query = ticketQuery(params),
        scope = params.get("view") || "all";
    const refresh = useCallback(() => setRevision((x) => x + 1), []);
    const update = useCallback(
        (changes: Record<string, string | null>, replace = false) => {
            setParams((current) => {
                const next = new URLSearchParams(current);
                Object.entries(changes).forEach(([key, value]) =>
                    value ? next.set(key, value) : next.delete(key),
                );
                window.history[replace ? "replaceState" : "pushState"](
                    {},
                    "",
                    `${window.location.pathname}${next.size ? `?${next}` : ""}`,
                );
                return next;
            });
        },
        [],
    );
    useEffect(() => {
        const pop = () => {
            const next = readQuery(window.location.search);
            setParams(next);
            setQueryInput(next.get("q") || "");
            setNewTicket(false);
        };
        window.addEventListener("popstate", pop);
        return () => window.removeEventListener("popstate", pop);
    }, []);
    useEffect(() => {
        if (queryInput.trim() === (params.get("q") || "")) return;
        const timer = setTimeout(
            () =>
                update(
                    { q: queryInput.trim(), page: null, ticket: null },
                    true,
                ),
            300,
        );
        return () => clearTimeout(timer);
    }, [queryInput, params, update]);
    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError(null);
        if (previousQuery.current !== query) setResult(null);
        previousQuery.current = query;
        api<Page<Ticket>>(`/tickets?${query}`, { signal: controller.signal })
            .then(setResult)
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [api, query, revision]);
    useEffect(() => {
        const controller = new AbortController();
        api<Page<Named>>("/assignees?per_page=100", {
            signal: controller.signal,
        })
            .then((r) =>
                setPeople(
                    Object.fromEntries([...r.data, user].map((p) => [p.id, p])),
                ),
            )
            .catch(() => {
                /* Unknown historical names use an explicit ID label. */
            });
        return () => controller.abort();
    }, [api, user]);
    useEffect(() => {
        if (!result) return;
        const controller = new AbortController();
        void Promise.allSettled(
            [...new Set(result.data.map((t) => t.client_id))].map(
                async (id) => {
                    const client = await api<{ data: Named }>(
                        `/clients/${id}`,
                        { signal: controller.signal },
                    );
                    if (!controller.signal.aborted)
                        setClients((existing) => ({
                            ...existing,
                            [id]: client.data,
                        }));
                },
            ),
        );
        return () => controller.abort();
    }, [api, result]);
    const open = (id: string) => {
        lastOpener.current = document.activeElement as HTMLElement;
        setNewTicket(false);
        update({ ticket: id });
    };
    const close = () => {
        update({ ticket: null });
        requestAnimationFrame(() => {
            const target = document.querySelector<HTMLElement>(
                `[data-ticket-id="${selected}"]`,
            );
            (target || lastOpener.current)?.focus();
        });
    };
    useEffect(() => {
        if (selected || newTicket)
            document.getElementById("workspace-content")?.focus();
    }, [selected, newTicket]);
    const clientName = (t: Ticket) =>
        clients[t.client_id]?.name || `Client #${t.client_id}`;
    const assigneeName = (t: Ticket) =>
        t.assigned_user_id
            ? people[t.assigned_user_id]?.name ||
              `Employee #${t.assigned_user_id}`
            : "Unassigned";
    function card(t: Ticket) {
        return (
            <button
                data-ticket-id={t.id}
                className={`ticket-card ${selected === t.id ? "selected" : ""}`}
                key={t.id}
                onClick={() => open(t.id)}
                aria-pressed={selected === t.id}
            >
                <span className="eyebrow">{number(t)}</span>
                <strong>{t.subject}</strong>
                <span>{clientName(t)}</span>
                <div className="badge-row">
                    <Badge value={t.status} />
                    <Badge value={t.priority} />
                </div>
                <small>{assigneeName(t)}</small>
            </button>
        );
    }
    const detail = selected && (
        <TicketDetail
            key={selected}
            id={selected}
            api={api}
            people={people}
            userId={user.id}
            capabilities={capabilities}
            changed={refresh}
            close={close}
            body={drafts[selected] || ""}
            setBody={(body) =>
                setDrafts((current) => ({ ...current, [selected]: body }))
            }
        />
    );
    return (
        <div
            className={`app-shell layout-${layout}`}
            inert={switching}
            aria-busy={switching}
        >
            <a
                className="skip-link"
                href={
                    area === "tickets"
                        ? "#workspace-content"
                        : `#${area}-content`
                }
            >
                Skip to workspace
            </a>
            <aside className="sidebar">
                <div className="brand">
                    <span className="brand-mark">C</span>
                    <span>CaseLantern</span>
                </div>
                <nav aria-label="Main">
                    <button
                        className={area === "tickets" ? "nav-active" : ""}
                        aria-current={area === "tickets" ? "page" : undefined}
                        onClick={() => {
                            setNewTicket(false);
                            update({ area: null, ticket: null });
                        }}
                    >
                        ▤ <span>Tickets</span>
                    </button>
                    <button
                        className={area === "clients" ? "nav-active" : ""}
                        aria-current={area === "clients" ? "page" : undefined}
                        onClick={() => update({ area: "clients" })}
                    >
                        ♧ <span>Clients</span>
                    </button>
                    {capabilities.includes("users.manage") && (
                        <button
                            className={area === "employees" ? "nav-active" : ""}
                            aria-current={
                                area === "employees" ? "page" : undefined
                            }
                            onClick={() => update({ area: "employees" })}
                        >
                            Employees
                        </button>
                    )}
                    {capabilities.includes("settings.manage") && (
                        <button
                            className={area === "settings" ? "nav-active" : ""}
                            aria-current={
                                area === "settings" ? "page" : undefined
                            }
                            onClick={() => update({ area: "settings" })}
                        >
                            Settings
                        </button>
                    )}
                    {capabilities.includes("platform.tenants.create") && (
                        <button
                            className={area === "platform" ? "nav-active" : ""}
                            aria-current={
                                area === "platform" ? "page" : undefined
                            }
                            onClick={() => update({ area: "platform" })}
                        >
                            New tenant
                        </button>
                    )}
                </nav>
                <div className="sidebar-bottom">
                    {tenantSwitcher}
                    <strong>{user.name}</strong>
                    <span className="role">{user.role}</span>
                    <button disabled={loggingOut} onClick={logout}>
                        Sign out
                    </button>
                </div>
            </aside>
            <main className="workspace">
                {area === "platform" &&
                    (capabilities.includes("platform.tenants.create") ? (
                        <TenantWizard api={api} />
                    ) : (
                        <p role="alert">Platform-owner access is required.</p>
                    ))}
                {area === "employees" &&
                    (capabilities.includes("users.manage") ? (
                        <Employees
                            api={api}
                            user={user}
                            accountChanged={accountChanged}
                        />
                    ) : (
                        <p role="alert">
                            Employee administration requires administrator
                            access.
                        </p>
                    ))}
                {area === "settings" &&
                    (capabilities.includes("settings.manage") ? (
                        <Settings api={api} />
                    ) : (
                        <p role="alert">
                            Organization settings require administrator access.
                        </p>
                    ))}
                <div hidden={area !== "clients"}>
                    <Clients
                        api={api}
                        active={area === "clients"}
                        deletedTickets={
                            capabilities.includes("tickets.restore")
                                ? (clientId) => (
                                      <DeletedTickets
                                          key={clientId}
                                          clientId={clientId}
                                          api={api}
                                          capabilities={capabilities}
                                          people={people}
                                          userId={user.id}
                                          changed={refresh}
                                      />
                                  )
                                : undefined
                        }
                        canCreate={capabilities.includes("clients.write")}
                        canLifecycle={capabilities.includes(
                            "clients.lifecycle",
                        )}
                        canCreateTicket={capabilities.includes("tickets.write")}
                        createTicket={(client) => {
                            setNewTicketClient(client);
                            setNewTicket(true);
                            update({
                                area: null,
                                ticket: null,
                            });
                        }}
                    />
                </div>
                <div hidden={area !== "tickets"}>
                    <header className="workspace-header">
                        <div>
                            <h1>Tickets</h1>
                        </div>
                        {capabilities.includes("tickets.write") && (
                            <button
                                className="primary"
                                onClick={() => {
                                    setNewTicketClient("");
                                    setNewTicket(true);
                                    update({ ticket: null });
                                }}
                            >
                                ＋ New ticket
                            </button>
                        )}
                    </header>
                    <div>
                        <div className="workspace-toolbar">
                            <div className="tabs" aria-label="Ticket scope">
                                {[
                                    ["all", "All tickets"],
                                    ["my", "My tickets"],
                                    ["unassigned", "Unassigned"],
                                ].map(([value, label]) => (
                                    <button
                                        key={value}
                                        aria-pressed={scope === value}
                                        onClick={() =>
                                            update({
                                                view: value,
                                                page: null,
                                                ticket: null,
                                            })
                                        }
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                            <div
                                className="view-switch"
                                aria-label="Ticket layout"
                            >
                                {(["table", "inbox", "board"] as Layout[]).map(
                                    (value) => (
                                        <button
                                            key={value}
                                            aria-pressed={layout === value}
                                            onClick={() =>
                                                update({ layout: value })
                                            }
                                        >
                                            {value === "table"
                                                ? "▤"
                                                : value === "inbox"
                                                  ? "◫"
                                                  : "▥"}{" "}
                                            <span>
                                                {value[0].toUpperCase() +
                                                    value.slice(1)}
                                            </span>
                                        </button>
                                    ),
                                )}
                            </div>
                        </div>
                        <section
                            className="filters"
                            aria-label="Ticket filters"
                        >
                            <label className="search">
                                Search tickets
                                <input
                                    type="search"
                                    placeholder="Ticket number or keywords…"
                                    maxLength={255}
                                    value={queryInput}
                                    onChange={(e) =>
                                        setQueryInput(e.target.value)
                                    }
                                />
                            </label>
                            <label>
                                Status
                                <select
                                    aria-label="Status"
                                    value={params.get("status") || ""}
                                    onChange={(e) =>
                                        update({
                                            status: e.target.value,
                                            page: null,
                                            ticket: null,
                                        })
                                    }
                                >
                                    <option value="">Active work</option>
                                    <option value="all">All statuses</option>
                                    {Object.entries(statuses).map(
                                        ([value, label]) => (
                                            <option key={value} value={value}>
                                                {label}
                                            </option>
                                        ),
                                    )}
                                </select>
                            </label>
                            <label>
                                Priority
                                <select
                                    aria-label="Priority"
                                    value={params.get("priority") || ""}
                                    onChange={(e) =>
                                        update({
                                            priority: e.target.value,
                                            page: null,
                                            ticket: null,
                                        })
                                    }
                                >
                                    <option value="">All priorities</option>
                                    {priorities.map((p) => (
                                        <option key={p}>{p}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Sort
                                <select
                                    aria-label="Sort"
                                    value={params.get("sort") || "newest"}
                                    onChange={(e) =>
                                        update({
                                            sort: e.target.value,
                                            page: null,
                                        })
                                    }
                                >
                                    <option value="newest">Newest first</option>
                                    <option value="oldest">Oldest first</option>
                                </select>
                            </label>
                            <button
                                onClick={() => {
                                    setQueryInput("");
                                    update({
                                        q: null,
                                        status: null,
                                        priority: null,
                                        client_id: null,
                                        assigned_user_id: null,
                                        page: null,
                                        ticket: null,
                                    });
                                }}
                            >
                                Clear filters
                            </button>
                            <button onClick={refresh} disabled={loading}>
                                Refresh
                            </button>
                        </section>
                        <div className="results-note">
                            <span>
                                {loading
                                    ? "Loading tickets…"
                                    : result
                                      ? `${result.meta.total} matching tickets`
                                      : "Unable to load tickets"}
                            </span>
                            <span>Active work excludes On Hold and Closed</span>
                        </div>
                        <div id="workspace-content" tabIndex={-1}>
                            <ErrorNotice error={error} />
                            {newTicket ? (
                                <NewTicket
                                    key={newTicketClient}
                                    initialClient={newTicketClient}
                                    api={api}
                                    close={() => setNewTicket(false)}
                                    created={(id) => {
                                        refresh();
                                        open(id);
                                    }}
                                />
                            ) : (
                                <>
                                    {loading && (
                                        <div
                                            className="panel empty"
                                            role="status"
                                        >
                                            Loading tickets…
                                        </div>
                                    )}
                                    {result && (
                                        <>
                                            {layout === "inbox" ? (
                                                <div className="inbox">
                                                    <section
                                                        className="inbox-queue"
                                                        aria-label="Ticket queue"
                                                    >
                                                        {result.data.map(card)}
                                                        {!result.data
                                                            .length && (
                                                            <p className="empty">
                                                                No matching
                                                                tickets.
                                                            </p>
                                                        )}
                                                    </section>
                                                    {detail || (
                                                        <section className="panel empty">
                                                            <h2>
                                                                Select a ticket
                                                            </h2>
                                                        </section>
                                                    )}
                                                </div>
                                            ) : selected ? (
                                                detail
                                            ) : !result.data.length ? (
                                                <section className="panel empty">
                                                    <h2>No matching tickets</h2>
                                                    <p>
                                                        Try another search or
                                                        clear your filters.
                                                    </p>
                                                </section>
                                            ) : layout === "table" ? (
                                                <div className="table-wrap panel">
                                                    <table>
                                                        <caption className="sr-only">
                                                            Tickets matching the
                                                            current filters
                                                        </caption>
                                                        <thead>
                                                            <tr>
                                                                <th>
                                                                    Ticket /
                                                                    subject
                                                                </th>
                                                                <th>Client</th>
                                                                <th>Status</th>
                                                                <th>
                                                                    Priority
                                                                </th>
                                                                <th>
                                                                    Assignee
                                                                </th>
                                                                <th>Updated</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {result.data.map(
                                                                (t) => (
                                                                    <tr
                                                                        key={
                                                                            t.id
                                                                        }
                                                                    >
                                                                        <td>
                                                                            <button
                                                                                data-ticket-id={
                                                                                    t.id
                                                                                }
                                                                                className="ticket-link"
                                                                                onClick={() =>
                                                                                    open(
                                                                                        t.id,
                                                                                    )
                                                                                }
                                                                            >
                                                                                <span>
                                                                                    {number(
                                                                                        t,
                                                                                    )}
                                                                                </span>
                                                                                <strong>
                                                                                    {
                                                                                        t.subject
                                                                                    }
                                                                                </strong>
                                                                            </button>
                                                                        </td>
                                                                        <td>
                                                                            {clientName(
                                                                                t,
                                                                            )}
                                                                        </td>
                                                                        <td>
                                                                            <Badge
                                                                                value={
                                                                                    t.status
                                                                                }
                                                                            />
                                                                        </td>
                                                                        <td>
                                                                            <Badge
                                                                                value={
                                                                                    t.priority
                                                                                }
                                                                            />
                                                                        </td>
                                                                        <td>
                                                                            {assigneeName(
                                                                                t,
                                                                            )}
                                                                        </td>
                                                                        <td>
                                                                            <time
                                                                                dateTime={
                                                                                    t.updated_at
                                                                                }
                                                                            >
                                                                                {time(
                                                                                    t.updated_at,
                                                                                )}
                                                                            </time>
                                                                        </td>
                                                                    </tr>
                                                                ),
                                                            )}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            ) : (
                                                <>
                                                    <p className="board-note">
                                                        Board shows this page of
                                                        results. Open a card to
                                                        change status or
                                                        assignment.
                                                    </p>
                                                    <div className="board">
                                                        {boardStatuses(
                                                            params.get(
                                                                "status",
                                                            ),
                                                        ).map((status) => (
                                                            <section
                                                                className="board-column"
                                                                key={status}
                                                                aria-label={
                                                                    statuses[
                                                                        status
                                                                    ]
                                                                }
                                                            >
                                                                <h2>
                                                                    <Badge
                                                                        value={
                                                                            status
                                                                        }
                                                                    />
                                                                    <span>
                                                                        {
                                                                            result.data.filter(
                                                                                (
                                                                                    t,
                                                                                ) =>
                                                                                    t.status ===
                                                                                    status,
                                                                            )
                                                                                .length
                                                                        }{" "}
                                                                        on this
                                                                        page
                                                                    </span>
                                                                </h2>
                                                                {result.data
                                                                    .filter(
                                                                        (t) =>
                                                                            t.status ===
                                                                            status,
                                                                    )
                                                                    .map(card)}
                                                                {!result.data.some(
                                                                    (t) =>
                                                                        t.status ===
                                                                        status,
                                                                ) && (
                                                                    <p className="empty">
                                                                        No
                                                                        tickets
                                                                        on this
                                                                        page
                                                                    </p>
                                                                )}
                                                            </section>
                                                        ))}
                                                    </div>
                                                </>
                                            )}
                                            <Pagination
                                                meta={result.meta}
                                                onPage={(page) =>
                                                    update({
                                                        page: String(page),
                                                        ticket: null,
                                                    })
                                                }
                                                busy={loading}
                                            />
                                        </>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
}
