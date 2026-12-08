import { RemoteSelect } from "./SearchableSelect";
import type { Api } from "./api";
import { errorText } from "./api";
import type { Page } from "./tickets";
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
    return (
        <RemoteSelect
            key={path}
            api={api}
            path={path}
            label={label}
            value={value}
            change={onChange}
        />
    );
}
