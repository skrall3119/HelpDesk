import { useEffect, useState } from "react";
import type { Api } from "./api";
import { ErrorNotice } from "./ui";
import { Modal } from "./management";
type Item = { id: string; name: string; role?: string; active?: boolean };
type Result = {
    data: Item[];
    home_tenant_id?: string;
    selected?: Item;
    meta: { current_page: number; last_page: number };
};
function Picker({
    api,
    path,
    label,
    value,
    change,
    empty,
    selectedName,
    disabled,
}: {
    api: Api;
    path: string;
    label: string;
    value: string;
    change: (id: string) => void;
    empty?: string;
    selectedName?: string;
    disabled: boolean;
}) {
    const [q, setQ] = useState(""),
        [page, setPage] = useState(1),
        [retry, setRetry] = useState(0);
    const [result, setResult] = useState<Result | null>(null),
        [error, setError] = useState<unknown>(null);
    useEffect(() => {
        const controller = new AbortController();
        setResult(null);
        setError(null);
        const timer = setTimeout(() => {
            api<Result>(
                `${path}${path.includes("?") ? "&" : "?"}per_page=50&page=${page}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}`,
                { signal: controller.signal },
            )
                .then((r) => {
                    if (!controller.signal.aborted) setResult(r);
                })
                .catch((e) => {
                    if (!controller.signal.aborted) setError(e);
                });
        }, 150);
        return () => {
            controller.abort();
            clearTimeout(timer);
        };
    }, [api, path, q, page, retry]);
    return (
        <fieldset disabled={disabled}>
            <legend>{label}</legend>
            <input
                type="search"
                aria-label={`Find ${label.toLowerCase()}`}
                placeholder="Search by name"
                value={q}
                onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                }}
            />
            <select
                aria-label={label}
                value={value}
                disabled={!result}
                onChange={(e) => change(e.target.value)}
            >
                <option value="">{empty || "Home tenant"}</option>
                {value && !result?.data.some((t) => t.id === value) && (
                    <option value={value}>
                        {selectedName || "Current tenant"}
                    </option>
                )}
                {result?.data.map((t) => (
                    <option key={t.id} value={t.id}>
                        {t.name}
                        {t.role ? ` — ${t.role}` : ""}
                        {t.active === false ? " (inactive)" : ""}
                    </option>
                ))}
            </select>
            {!result && !error && <p role="status">Loading…</p>}
            {result && result.meta.last_page > 1 && (
                <div className="tenant-pages">
                    <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => p - 1)}
                    >
                        Previous {label.toLowerCase()} page
                    </button>
                    <span>
                        {page} / {result.meta.last_page}
                    </span>
                    <button
                        type="button"
                        disabled={page >= result.meta.last_page}
                        onClick={() => setPage((p) => p + 1)}
                    >
                        Next {label.toLowerCase()} page
                    </button>
                </div>
            )}
            <ErrorNotice error={error} />
            {Boolean(error) && (
                <button type="button" onClick={() => setRetry((n) => n + 1)}>
                    Retry {label.toLowerCase()} list
                </button>
            )}
        </fieldset>
    );
}
export function TenantSwitcher({
    api,
    busy,
    change,
    tenant,
    user,
    userName,
}: {
    api: Api;
    busy: boolean;
    change: (tenant: string, user: string) => Promise<void>;
    tenant: string;
    user: string;
    userName: string;
}) {
    const [open, setOpen] = useState(false),
        [draftTenant, setTenant] = useState(tenant),
        [draftUser, setUser] = useState(user);
    const [tenantName, setTenantName] = useState("");
    const [home, setHome] = useState(""),
        [error, setError] = useState<unknown>(null),
        [retry, setRetry] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        api<Result>("/platform/tenants?per_page=1", {
            signal: controller.signal,
            headers: tenant ? { "X-CaseLantern-Tenant": tenant } : {},
        })
            .then((r) => {
                if (!controller.signal.aborted) {
                    setHome(r.home_tenant_id || "");
                    setTenantName(r.selected?.name || "");
                }
            })
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            });
        return () => controller.abort();
    }, [api, tenant, open, retry]);
    return (
        <>
            <button
                data-view-switch
                onClick={() => {
                    setTenant(tenant);
                    setUser(user);
                    setError(null);
                    setOpen(true);
                }}
            >
                Change view
            </button>
            <small>
                {tenantName}
                {tenantName ? " · " : ""}
                {user ? `Viewing as ${userName}` : "Owner view"}
            </small>
            {open && (
                <Modal
                    title="Change view"
                    close={() => {
                        if (!busy) setOpen(false);
                    }}
                >
                    <form
                        onSubmit={async (e) => {
                            e.preventDefault();
                            setError(null);
                            const outsideForm = [
                                ...document.querySelectorAll("form"),
                            ].some((f) => f !== e.currentTarget);
                            if (
                                outsideForm &&
                                !window.confirm(
                                    "Change view? Unsaved workspace edits will be discarded.",
                                )
                            )
                                return;
                            try {
                                await change(draftTenant || home, draftUser);
                                setOpen(false);
                            } catch (e) {
                                setError(e);
                            }
                        }}
                    >
                        <Picker
                            api={api}
                            path="/platform/tenants"
                            label="Tenant"
                            value={draftTenant}
                            disabled={busy}
                            change={(id) => {
                                setTenant(id);
                                setUser("");
                            }}
                        />
                        {home && (
                            <Picker
                                key={draftTenant || home}
                                api={api}
                                path={`/platform/users?tenant_id=${draftTenant || home}`}
                                label="User"
                                value={draftUser}
                                selectedName={
                                    draftUser === user ? userName : undefined
                                }
                                empty="My owner view"
                                disabled={busy}
                                change={setUser}
                            />
                        )}
                        <p>
                            Select My owner view to use your full platform
                            access.
                        </p>
                        <ErrorNotice error={error} />
                        {!home && Boolean(error) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setError(null);
                                    setRetry((n) => n + 1);
                                }}
                            >
                                Retry view options
                            </button>
                        )}
                        <div className="form-actions">
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setOpen(false)}
                            >
                                Cancel
                            </button>
                            <button
                                className="primary"
                                disabled={busy || !home}
                            >
                                {busy ? "Changing view…" : "Apply view"}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}
        </>
    );
}
