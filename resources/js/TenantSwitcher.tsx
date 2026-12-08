import { useEffect, useState } from "react";
import type { Api } from "./api";
import { ErrorNotice } from "./ui";
type Tenant = { id: string; name: string; slug: string; active: boolean };
type Result = {
    data: Tenant[];
    selected: Tenant;
    home_tenant_id: string;
    meta: { current_page: number; last_page: number };
};

export function TenantSwitcher({
    api,
    busy,
    change,
}: {
    api: Api;
    busy: boolean;
    change: (id: string) => Promise<void>;
}) {
    const [query, setQuery] = useState(""),
        [page, setPage] = useState(1),
        [revision, setRevision] = useState(0);
    const [result, setResult] = useState<Result | null>(null),
        [error, setError] = useState<unknown>(null),
        [loading, setLoading] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError(null);
        const timer = setTimeout(() => {
            api<Result>(
                `/platform/tenants?per_page=50&page=${page}${query ? `&q=${encodeURIComponent(query)}` : ""}`,
                { signal: controller.signal },
            )
                .then((next) => {
                    if (!controller.signal.aborted) setResult(next);
                })
                .catch((e) => {
                    if (!controller.signal.aborted) setError(e);
                })
                .finally(() => {
                    if (!controller.signal.aborted) setLoading(false);
                });
        }, 200);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [api, query, page, revision]);
    const select = async (id: string) => {
        if (busy || id === result?.selected.id) return;
        if (
            document.querySelector("form, dialog[open]") &&
            !window.confirm(
                "Switch tenant? Unsaved edits in this workspace will be discarded.",
            )
        )
            return;
        setError(null);
        try {
            await change(id);
        } catch (e) {
            setError(e);
        }
    };
    return (
        <section
            className="tenant-switcher"
            aria-label="Platform owner tenant selection"
        >
            <strong>Platform owner</strong>
            <label htmlFor="tenant-search">Find tenant</label>
            <input
                id="tenant-search"
                type="search"
                value={query}
                disabled={busy}
                placeholder="Name or subdomain"
                onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                }}
            />
            <label htmlFor="tenant-switch">Viewing tenant</label>
            <select
                id="tenant-switch"
                value={result?.selected.id || ""}
                disabled={busy || loading || !result}
                onChange={(e) => void select(e.target.value)}
            >
                {!result && <option value="">Loading tenants…</option>}
                {result &&
                    !result.data.some((t) => t.id === result.selected.id) && (
                        <option value={result.selected.id}>
                            {result.selected.name}
                        </option>
                    )}
                {result?.data.map((t) => (
                    <option key={t.id} value={t.id}>
                        {t.name}
                        {!t.active ? " (inactive)" : ""}
                    </option>
                ))}
            </select>
            {result && (
                <p className="tenant-context">
                    {result.selected.slug}
                    {!result.selected.active ? " · Inactive tenant" : ""}
                </p>
            )}
            {result && result.meta.last_page > 1 && (
                <div className="tenant-pages">
                    <button
                        disabled={busy || loading || page <= 1}
                        onClick={() => setPage((n) => n - 1)}
                    >
                        Previous
                    </button>
                    <span>
                        {page} / {result.meta.last_page}
                    </span>
                    <button
                        disabled={
                            busy || loading || page >= result.meta.last_page
                        }
                        onClick={() => setPage((n) => n + 1)}
                    >
                        Next
                    </button>
                </div>
            )}
            {result && result.selected.id !== result.home_tenant_id && (
                <button
                    disabled={busy}
                    onClick={() => void select(result.home_tenant_id)}
                >
                    Return to home tenant
                </button>
            )}
            {(loading || busy) && (
                <p role="status">
                    {busy ? "Switching tenant…" : "Loading tenants…"}
                </p>
            )}
            <ErrorNotice error={error} />
            {Boolean(error) && (
                <button
                    disabled={busy}
                    onClick={() => setRevision((n) => n + 1)}
                >
                    Retry tenant list
                </button>
            )}
        </section>
    );
}
