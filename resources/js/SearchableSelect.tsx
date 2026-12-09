import {
    Children,
    isValidElement,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
import type { ReactNode } from "react";
import { errorText } from "./api";
import type { Api } from "./api";
export type Choice = {
    id: string;
    name: string;
    role?: string;
    active?: boolean;
};
export type ChoicePage = {
    data: Choice[];
    meta: { current_page: number; last_page: number };
    home_tenant_id?: string;
    selected?: Choice;
};
const display = (item: Choice) =>
    item.name +
    (item.role ? ` — ${item.role}` : "") +
    (item.active === false ? " (inactive)" : "");
type Props = {
    id?: string;
    label?: string;
    ariaLabel?: string;
    value: string;
    change: (value: string) => void;
    choices: Choice[];
    selectedName?: string;
    disabled?: boolean;
    required?: boolean;
    query: string;
    search: (query: string) => void;
    loading?: boolean;
    error?: unknown;
    retry?: () => void;
    page?: number;
    lastPage?: number;
    onPage?: (page: number) => void;
};
function Combobox({
    id: providedId,
    label,
    ariaLabel,
    value,
    change,
    choices,
    selectedName,
    disabled = false,
    required = false,
    query,
    search,
    loading,
    error,
    retry,
    page = 1,
    lastPage = 1,
    onPage,
}: Props) {
    const generated = useId(),
        id = providedId || generated,
        input = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false),
        [active, setActive] = useState(0);
    const title = label || ariaLabel || "Options";
    const selectedLabel =
        choices.find((c) => c.id === value)?.name ||
        selectedName ||
        (value ? `Selected #${value}` : "");
    useEffect(() => {
        input.current?.setCustomValidity(
            required && !value ? "Select an option from the list." : "",
        );
    }, [required, value]);
    useEffect(() => {
        setActive(0);
    }, [query, page]);
    useEffect(() => {
        if (open)
            document
                .getElementById(`${id}-option-${active}`)
                ?.scrollIntoView({ block: "nearest" });
    }, [active, open, id]);
    const close = () => {
        setOpen(false);
        search("");
        onPage?.(1);
        setActive(0);
    };
    const show = () => {
        setOpen(true);
        search("");
        onPage?.(1);
        setActive(0);
    };
    const choose = (item: Choice) => {
        if (disabled || input.current?.matches(":disabled")) return;
        change(item.id);
        close();
    };
    return (
        <div
            className="view-picker"
            onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                    close();
            }}
        >
            {label && <label htmlFor={id}>{label}</label>}
            <div className="view-picker-input">
                <input
                    ref={input}
                    id={id}
                    role="combobox"
                    type="text"
                    autoComplete="off"
                    aria-label={ariaLabel}
                    disabled={disabled}
                    aria-required={required || undefined}
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={open ? `${id}-list` : undefined}
                    aria-activedescendant={
                        open && choices[active]
                            ? `${id}-option-${active}`
                            : undefined
                    }
                    placeholder={open ? "Search…" : "Select…"}
                    value={open ? query : selectedLabel}
                    onClick={() => {
                        if (!open) show();
                    }}
                    onChange={(e) => {
                        search(e.target.value);
                        setOpen(true);
                        onPage?.(1);
                        setActive(0);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "Escape" && open) {
                            e.preventDefault();
                            e.stopPropagation();
                            close();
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
                                            choices.length - 1,
                                            n +
                                                (e.key === "ArrowDown"
                                                    ? 1
                                                    : -1),
                                        ),
                                    ),
                                );
                        } else if (e.key === "Enter") {
                            e.preventDefault();
                            if (open && choices[active])
                                choose(choices[active]);
                            else show();
                        }
                    }}
                />
                <span aria-hidden="true">▾</span>
            </div>
            {open && (
                <div className="view-picker-popup">
                    <ul
                        id={`${id}-list`}
                        role="listbox"
                        aria-label={`${title} options`}
                        className="view-picker-options"
                    >
                        {choices.map((item, i) => (
                            <li
                                id={`${id}-option-${i}`}
                                key={item.id}
                                role="option"
                                data-value={item.id}
                                aria-selected={item.id === value}
                                className={i === active ? "option-active" : ""}
                                onMouseDown={(e) => e.preventDefault()}
                                onMouseMove={() => setActive(i)}
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    choose(item);
                                }}
                            >
                                {display(item)}
                            </li>
                        ))}
                    </ul>
                    {loading && <p role="status">Loading…</p>}
                    {!loading &&
                        !error &&
                        choices.filter((c) => c.id).length === 0 && (
                            <p role="status">No matching options.</p>
                        )}
                    {lastPage > 1 && (
                        <div className="tenant-pages">
                            <button
                                type="button"
                                disabled={page <= 1 || loading}
                                onClick={() => onPage?.(page - 1)}
                            >
                                Previous {title.toLowerCase()} page
                            </button>
                            <span>
                                {page} / {lastPage}
                            </span>
                            <button
                                type="button"
                                disabled={page >= lastPage || loading}
                                onClick={() => onPage?.(page + 1)}
                            >
                                Next {title.toLowerCase()} page
                            </button>
                        </div>
                    )}
                    {Boolean(error) && (
                        <div className="notice error" role="alert">
                            {errorText(error)}
                        </div>
                    )}
                    {Boolean(error) && retry && (
                        <button type="button" onClick={retry}>
                            Retry {title.toLowerCase()} list
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
export function RemoteSelect({
    api,
    path,
    label,
    value,
    change,
    empty,
    selectedName,
    disabled = false,
    required = false,
}: {
    api: Api;
    path: string;
    label: string;
    value: string;
    change: (id: string) => void;
    empty?: string;
    selectedName?: string;
    disabled?: boolean;
    required?: boolean;
}) {
    const [query, setQuery] = useState(""),
        [page, setPage] = useState(1),
        [revision, setRevision] = useState(0),
        [names, setNames] = useState<Record<string, string>>({});
    const [result, setResult] = useState<ChoicePage | null>(null),
        [error, setError] = useState<unknown>(null);
    useEffect(() => {
        const controller = new AbortController();
        setResult(null);
        setError(null);
        if (!path) return () => controller.abort();
        const timer = setTimeout(() => {
            api<ChoicePage>(
                `${path}${path.includes("?") ? "&" : "?"}per_page=50&page=${page}${query.trim() ? `&q=${encodeURIComponent(query.trim())}` : ""}`,
                { signal: controller.signal },
            )
                .then((r) => {
                    if (!controller.signal.aborted) {
                        setResult(r);
                        setNames((n) => ({
                            ...n,
                            ...Object.fromEntries(
                                r.data.map((c) => [c.id, c.name]),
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
    }, [api, path, query, page, revision]);
    useEffect(() => {
        if (!path || !value || selectedName || names[value]) return;
        const route = path.split("?")[0];
        if (!/^\/clients(?:\/\d+\/contacts)?$/.test(route)) return;
        const controller = new AbortController();
        api<{ data: Choice }>(`${route}/${value}`, {
            signal: controller.signal,
        })
            .then((r) => {
                if (
                    !controller.signal.aborted &&
                    typeof r.data?.name === "string"
                )
                    setNames((n) => ({ ...n, [value]: r.data.name }));
            })
            .catch(() => {});
        return () => controller.abort();
    }, [api, path, value, selectedName, names]);
    const choices = [
        { id: "", name: empty || `Select ${label.toLowerCase()}` },
        ...(result?.data || []),
    ];
    return (
        <Combobox
            label={label}
            value={value}
            change={change}
            choices={choices}
            selectedName={names[value] || selectedName}
            disabled={disabled || !path}
            required={required}
            query={query}
            search={(q) => {
                if (q !== query) {
                    setQuery(q);
                    setResult(null);
                }
            }}
            loading={!!path && !result && !error}
            error={error}
            retry={() => setRevision((n) => n + 1)}
            page={page}
            lastPage={result?.meta.last_page}
            onPage={setPage}
        />
    );
}
export function Select({
    children,
    value,
    onChange,
    id,
    disabled,
    required,
    "aria-label": ariaLabel,
}: {
    children: ReactNode;
    value: string;
    onChange: (value: string) => void;
    id?: string;
    disabled?: boolean;
    required?: boolean;
    "aria-label"?: string;
}) {
    const [query, setQuery] = useState("");
    const choices = Children.toArray(children).flatMap((child) => {
        if (
            !isValidElement<{ value?: string; children: ReactNode }>(child) ||
            child.type !== "option"
        )
            return [];
        const name = Children.toArray(child.props.children).join("");
        return [{ id: child.props.value ?? name, name }];
    });
    return (
        <Combobox
            id={id}
            ariaLabel={ariaLabel}
            value={value}
            change={onChange}
            choices={choices.filter((c) =>
                c.name.toLowerCase().includes(query.trim().toLowerCase()),
            )}
            selectedName={choices.find((c) => c.id === value)?.name}
            disabled={disabled}
            required={required}
            query={query}
            search={setQuery}
        />
    );
}
