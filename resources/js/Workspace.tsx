import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Api } from "./api";
import { ErrorNotice, Pagination } from "./ui";
import { readQuery, ticketQuery } from "./tickets";
import type { Layout, Named, Page, Ticket, User } from "./tickets";
import { TicketDetail } from "./TicketDetail";
import { NewTicket } from "./NewTicket";
import { Clients } from "./Clients";
import { Employees, Settings } from "./Administration";
import { DeletedTickets } from "./TicketManagement";
import { TenantWizard } from "./TenantWizard";
import { TicketFilters } from "./TicketFilters";
import { TicketResults } from "./TicketResults";

export function Workspace({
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
    const query = ticketQuery(params);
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
                        <TicketFilters
                            params={params}
                            layout={layout}
                            queryInput={queryInput}
                            setQueryInput={setQueryInput}
                            update={update}
                            refresh={refresh}
                            loading={loading}
                        />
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
                                            <TicketResults
                                                tickets={result.data}
                                                layout={layout}
                                                statusFilter={params.get(
                                                    "status",
                                                )}
                                                people={people}
                                                selected={selected}
                                                open={open}
                                                detail={detail}
                                            />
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
