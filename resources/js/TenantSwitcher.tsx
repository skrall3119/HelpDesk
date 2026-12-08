import { useEffect, useId, useState } from "react";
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
    const id = useId();
    const [q, setQ] = useState(""),
        [page, setPage] = useState(1),
        [retry, setRetry] = useState(0);
    const [open, setOpen] = useState(false),
        [active, setActive] = useState(0);
    const [names, setNames] = useState<Record<string, string>>({});
    const [result, setResult] = useState<Result | null>(null),
        [error, setError] = useState<unknown>(null);
    const display = (item: Item) =>
        item.name +
        (item.role ? " — " + item.role : "") +
        (item.active === false ? " (inactive)" : "");
    const emptyLabel = empty || "Home tenant";
    const selectedLabel = value
        ? names[value] || selectedName || "Current tenant"
        : emptyLabel;
    useEffect(() => {
        const controller = new AbortController();
        setResult(null);
        setError(null);
        setActive(0);
        const timer = setTimeout(() => {
            api<Result>(
                path +
                    (path.includes("?") ? "&" : "?") +
                    "per_page=50&page=" +
                    page +
                    (q.trim() ? "&q=" + encodeURIComponent(q.trim()) : ""),
                { signal: controller.signal },
            )
                .then((r) => {
                    if (!controller.signal.aborted) {
                        setResult(r);
                        setNames((old) => ({
                            ...old,
                            ...Object.fromEntries(
                                r.data.map((item) => [item.id, display(item)]),
                            ),
                        }));
                    }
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
    const options = [{ id: "", name: emptyLabel }, ...(result?.data || [])];
    const choose = (item: Item) => {
        change(item.id);
        setOpen(false);
        setQ("");
        setPage(1);
    };
    const show = () => {
        setOpen(true);
        setQ("");
        setPage(1);
        setActive(0);
    };
    useEffect(() => {
        if (open)
            document
                .getElementById(id + "-option-" + active)
                ?.scrollIntoView({ block: "nearest" });
    }, [active, open, id]);
    return (
        <fieldset
            disabled={disabled}
            className="view-picker"
            onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setOpen(false);
                    setQ("");
                    setPage(1);
                }
            }}
        >
            <label htmlFor={id}>{label}</label>
            <div className="view-picker-input">
                <input
                    id={id}
                    role="combobox"
                    type="text"
                    autoComplete="off"
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={id + "-list"}
                    aria-activedescendant={
                        open ? id + "-option-" + active : undefined
                    }
                    placeholder={open ? "Search by name" : selectedLabel}
                    value={open ? q : selectedLabel}
                    onClick={() => {
                        if (!open) show();
                    }}
                    onChange={(e) => {
                        setQ(e.target.value);
                        setOpen(true);
                        setPage(1);
                        setResult(null);
                        setActive(0);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "Escape" && open) {
                            e.preventDefault();
                            e.stopPropagation();
                            setOpen(false);
                            setQ("");
                            setPage(1);
                        } else if (
                            e.key === "ArrowDown" ||
                            e.key === "ArrowUp"
                        ) {
                            e.preventDefault();
                            if (!open) show();
                            else
                                setActive((n) =>
                                    Math.max(
                                        0,
                                        Math.min(
                                            options.length - 1,
                                            n +
                                                (e.key === "ArrowDown"
                                                    ? 1
                                                    : -1),
                                        ),
                                    ),
                                );
                        } else if (e.key === "Enter") {
                            e.preventDefault();
                            if (open && options[active])
                                choose(options[active]);
                            else show();
                        }
                    }}
                />
                <span aria-hidden="true">▾</span>
            </div>
            {open && (
                <div className="view-picker-popup">
                    <ul
                        id={id + "-list"}
                        role="listbox"
                        aria-label={label + " options"}
                        className="view-picker-options"
                    >
                        {options.map((item, i) => (
                            <li
                                id={id + "-option-" + i}
                                key={item.id}
                                role="option"
                                aria-selected={item.id === value}
                                className={i === active ? "option-active" : ""}
                                onMouseDown={(e) => e.preventDefault()}
                                onMouseMove={() => setActive(i)}
                                onClick={() => choose(item)}
                            >
                                {display(item)}
                            </li>
                        ))}
                    </ul>
                    {!result && !error && <p role="status">Loading…</p>}
                    {result && !result.data.length && (
                        <p role="status">No matching {label.toLowerCase()}s.</p>
                    )}
                    {result && result.meta.last_page > 1 && (
                        <div className="tenant-pages">
                            <button
                                type="button"
                                disabled={page <= 1}
                                onClick={() => setPage((n) => n - 1)}
                            >
                                Previous {label.toLowerCase()} page
                            </button>
                            <span>
                                {page} / {result.meta.last_page}
                            </span>
                            <button
                                type="button"
                                disabled={page >= result.meta.last_page}
                                onClick={() => setPage((n) => n + 1)}
                            >
                                Next {label.toLowerCase()} page
                            </button>
                        </div>
                    )}
                    <ErrorNotice error={error} />
                    {Boolean(error) && (
                        <button
                            type="button"
                            onClick={() => setRetry((n) => n + 1)}
                        >
                            Retry {label.toLowerCase()} list
                        </button>
                    )}
                </div>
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
    const [currentTenantName, setCurrentTenantName] = useState("");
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
                    setCurrentTenantName(r.selected?.name || "");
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
                            selectedName={
                                draftTenant === tenant
                                    ? currentTenantName
                                    : undefined
                            }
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
