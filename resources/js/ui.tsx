import { useEffect, useState } from "react";
import type { Api } from "./api";
import { errorText } from "./api";
import type { Named, Page } from "./tickets";
import { statuses } from "./tickets";

export function Badge({ value }: { value: string }) {
    return (
        <span className={`badge badge-${value}`}>
            {statuses[value as keyof typeof statuses] || value}
        </span>
    );
}
export function ErrorNotice({ error }: { error: unknown }) {
    return error ? (
        <div className="notice error" role="alert">
            {errorText(error)}
        </div>
    ) : null;
}
export function Pagination({
    meta,
    onPage,
    busy = false,
}: {
    meta: Page<unknown>["meta"];
    onPage: (page: number) => void;
    busy?: boolean;
}) {
    return (
        <nav className="pagination" aria-label="Pagination">
            <span>
                {meta.total} results · Page {meta.current_page} of{" "}
                {Math.max(1, meta.last_page)}
            </span>
            <div>
                <button
                    disabled={busy || meta.current_page <= 1}
                    onClick={() => onPage(meta.current_page - 1)}
                >
                    Previous
                </button>
                <button
                    disabled={busy || meta.current_page >= meta.last_page}
                    onClick={() => onPage(meta.current_page + 1)}
                >
                    Next
                </button>
            </div>
        </nav>
    );
}
// Paginated/searchable lookups avoid silently truncating clients or employees.
export function Lookup({
    api,
    path,
    label,
    value,
    onChange,
}: {
    api: Api;
    path: string;
    label: string;
    value: string;
    onChange: (id: string) => void;
}) {
    const [page, setPage] = useState(1),
        [query, setQuery] = useState(""),
        [result, setResult] = useState<Page<Named> | null>(null);
    const [error, setError] = useState<unknown>(null);
    useEffect(() => {
        const controller = new AbortController();
        setResult(null);
        setError(null);
        if (!path) return () => controller.abort();
        const timer = setTimeout(() => {
            const separator = path.includes("?") ? "&" : "?";
            const search = path.startsWith("/assignees")
                ? ""
                : `&q=${encodeURIComponent(query.trim())}`;
            api<Page<Named>>(
                `${path}${separator}page=${page}&per_page=25${query.trim() ? search : ""}`,
                { signal: controller.signal },
            )
                .then(setResult)
                .catch((e) => {
                    if (!controller.signal.aborted) setError(e);
                });
        }, 200);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [api, path, query, page]);
    return (
        <fieldset className="lookup">
            <legend>{label}</legend>
            {!path.startsWith("/assignees") && (
                <input
                    aria-label={`Search ${label.toLowerCase()}`}
                    placeholder="Search by name"
                    value={query}
                    onChange={(e) => {
                        setQuery(e.target.value);
                        setPage(1);
                    }}
                />
            )}
            <select
                aria-label={label}
                value={value}
                onChange={(e) => onChange(e.target.value)}
            >
                <option value="">Select {label.toLowerCase()}</option>
                {value && !result?.data.some((x) => x.id === value) && (
                    <option value={value}>Selected #{value}</option>
                )}
                {result?.data.map((x) => (
                    <option key={x.id} value={x.id}>
                        {x.name}
                    </option>
                ))}
            </select>
            {!path ? (
                <small>Select a client first.</small>
            ) : (
                !result &&
                !error && <small role="status">Loading options…</small>
            )}
            <ErrorNotice error={error} />
            {result && result.meta.last_page > 1 && (
                <Pagination meta={result.meta} onPage={setPage} />
            )}
        </fieldset>
    );
}
