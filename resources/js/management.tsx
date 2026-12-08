import { Select } from "./SearchableSelect";
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ApiError, json } from "./api";
import type { Api } from "./api";
import { ErrorNotice, Lookup, Pagination } from "./ui";
import type { Page } from "./tickets";

export type RecordData = Record<string, unknown> & {
    id?: string;
    updated_at?: string;
};
export type Field = {
    key: string;
    label: string;
    required?: boolean;
    type?: string;
    max?: number;
    options?: string[][];
    lookup?: string | ((values: Record<string, string>) => string);
    clears?: string;
};
export const nameField: Field = {
    key: "name",
    label: "Name",
    required: true,
    max: 255,
};
export const emailField: Field = {
    key: "email",
    label: "Email",
    type: "email",
    max: 254,
};
export const phoneField: Field = {
    key: "phone",
    label: "Phone",
    type: "tel",
    max: 50,
};
export const text = (value: unknown) => (value == null ? "" : String(value));

export function Modal({
    title,
    close,
    children,
}: {
    title: string;
    close: () => void;
    children: ReactNode;
}) {
    const dialog = useRef<HTMLDialogElement>(null),
        titleId = useId();
    useEffect(() => {
        const opener = document.activeElement as HTMLElement | null;
        dialog.current?.showModal();
        return () => {
            if (opener?.isConnected) opener.focus();
        };
    }, []);
    return (
        <dialog
            className="management-dialog"
            ref={dialog}
            aria-labelledby={titleId}
            onKeyDown={(e) => {
                if (e.key !== "Tab") return;
                const controls = Array.from(
                    dialog.current?.querySelectorAll<HTMLElement>(
                        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
                    ) || [],
                ).filter((element) => element.getClientRects().length > 0);
                const first = controls[0],
                    last = controls.at(-1);
                if (!first) {
                    e.preventDefault();
                    return;
                }
                if (
                    e.shiftKey &&
                    (document.activeElement === first ||
                        !controls.includes(
                            document.activeElement as HTMLElement,
                        ))
                ) {
                    e.preventDefault();
                    last?.focus();
                } else if (
                    !e.shiftKey &&
                    (document.activeElement === last ||
                        !controls.includes(
                            document.activeElement as HTMLElement,
                        ))
                ) {
                    e.preventDefault();
                    first.focus();
                }
            }}
            onCancel={(e) => {
                e.preventDefault();
                close();
            }}
        >
            <h2 id={titleId}>{title}</h2>
            {children}
        </dialog>
    );
}

export function Validation({ error }: { error: unknown }) {
    return (
        <>
            <ErrorNotice error={error} />
            {error instanceof ApiError &&
                Object.keys(error.errors).length > 0 && (
                    <ul className="field-error" aria-label="Validation errors">
                        {Object.entries(error.errors).map(
                            ([field, messages]) => (
                                <li key={field}>
                                    {field.replaceAll("_", " ")}:{" "}
                                    {messages.join(" ")}
                                </li>
                            ),
                        )}
                    </ul>
                )}
        </>
    );
}

// GET the editing baseline; only explicit edits enter PATCH requests. Historic inactive
// ticket relationships therefore remain untouched unless the user changes them.
export function RecordForm({
    api,
    path,
    readPath,
    title,
    fields,
    close,
    saved,
    help,
    defaults = {},
}: {
    api: Api;
    path: string;
    readPath?: string;
    title: string;
    fields: Field[];
    close: () => void;
    saved: (record: RecordData) => void;
    help?: string;
    defaults?: Record<string, string>;
}) {
    const [record, setRecord] = useState<RecordData | null>(
        readPath ? null : {},
    );
    const [values, setValues] = useState<Record<string, string>>(defaults),
        [baseline, setBaseline] = useState<Record<string, string>>(defaults);
    const [error, setError] = useState<unknown>(null),
        [busy, setBusy] = useState(false),
        [revision, setRevision] = useState(0);
    const [review, setReview] = useState(false);
    const errorBox = useRef<HTMLDivElement>(null);
    const loadedBaseline = useRef<Record<string, string> | null>(null);
    const dirty = JSON.stringify(values) !== JSON.stringify(baseline);
    const conflict = error instanceof ApiError && error.status === 409;
    useEffect(() => {
        if (!readPath) return;
        const controller = new AbortController();
        setRecord(null);
        setError(null);
        api<{ data: RecordData }>(readPath, { signal: controller.signal })
            .then(({ data }) => {
                if (controller.signal.aborted) return;
                const loaded = Object.fromEntries(
                    fields.map((f) => [f.key, text(data[f.key])]),
                );
                setRecord(data);
                setBaseline(loaded);
                const previous = loadedBaseline.current;
                if (!previous) setValues(loaded);
                else {
                    setValues((current) =>
                        Object.fromEntries(
                            fields.map((f) => [
                                f.key,
                                current[f.key] !== previous[f.key]
                                    ? current[f.key]
                                    : loaded[f.key],
                            ]),
                        ),
                    );
                    setReview(true);
                }
                loadedBaseline.current = loaded;
            })
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            });
        return () => controller.abort();
        // Field definitions are immutable for the lifetime of this form.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [api, readPath, revision]);
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);
    useEffect(() => {
        if (error) errorBox.current?.focus();
    }, [error]);
    const cancel = () => {
        if (!busy && (!dirty || window.confirm("Discard unsaved changes?")))
            close();
    };
    return (
        <Modal title={title} close={cancel}>
            <div ref={errorBox} tabIndex={-1}>
                <Validation error={error} />
            </div>
            {(!record || conflict) && (
                <button
                    disabled={busy}
                    onClick={() => setRevision((n) => n + 1)}
                >
                    Reload current record
                </button>
            )}
            {conflict && (
                <p>
                    Your input is preserved. Reload and review the current
                    record before saving again.
                </p>
            )}
            {!record ? (
                <p role="status">
                    {error ? "Record could not be loaded." : "Loading…"}
                </p>
            ) : (
                <form
                    onSubmit={async (e) => {
                        e.preventDefault();
                        if (busy || conflict || review) return;
                        const payload: Record<string, unknown> = {};
                        for (const f of fields) {
                            const value = values[f.key] || "";
                            if (!readPath || value !== (baseline[f.key] || ""))
                                payload[f.key] =
                                    f.type === "password"
                                        ? value
                                        : value.trim() || null;
                        }
                        if (
                            fields.some((f) => f.key === "job_title") &&
                            !values.email?.trim() &&
                            !values.phone?.trim()
                        ) {
                            setError(
                                new Error(
                                    "Enter an email address or phone number.",
                                ),
                            );
                            return;
                        }
                        if (
                            fields.some((f) => f.type === "password") &&
                            new TextEncoder().encode(values.password || "")
                                .length > 72
                        ) {
                            setError(
                                new Error(
                                    "Password must be at most 72 UTF-8 bytes.",
                                ),
                            );
                            return;
                        }
                        if (readPath) payload.updated_at = record.updated_at;
                        setBusy(true);
                        setError(null);
                        try {
                            const result = await api<{ data: RecordData }>(
                                path,
                                json(payload, readPath ? "PATCH" : "POST"),
                            );
                            saved(result.data);
                        } catch (e) {
                            setError(e);
                        } finally {
                            setBusy(false);
                        }
                    }}
                >
                    {help && <p className="muted">{help}</p>}
                    <p className="muted">Fields marked * are required.</p>
                    {review && (
                        <section className="notice" aria-label="Current record">
                            <h3>Review current values</h3>
                            <dl>
                                {fields
                                    .filter((f) => f.type !== "password")
                                    .map((f) => (
                                        <div key={f.key}>
                                            <dt>{f.label}</dt>
                                            <dd className="plain-text">
                                                {baseline[f.key] ||
                                                    "Not provided"}
                                            </dd>
                                        </div>
                                    ))}
                            </dl>
                            <button
                                type="button"
                                onClick={() => setReview(false)}
                            >
                                Keep my edits after review
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setValues(baseline);
                                    setReview(false);
                                }}
                            >
                                Use current values
                            </button>
                        </section>
                    )}
                    <fieldset disabled={busy} className="management-fields">
                        {fields.map((f) =>
                            f.lookup ? (
                                <Lookup
                                    key={f.key}
                                    api={api}
                                    path={
                                        typeof f.lookup === "string"
                                            ? f.lookup
                                            : f.lookup(values)
                                    }
                                    label={f.label}
                                    value={values[f.key] || ""}
                                    onChange={(value) =>
                                        setValues((v) => ({
                                            ...v,
                                            [f.key]: value,
                                            ...(f.clears
                                                ? { [f.clears]: "" }
                                                : {}),
                                        }))
                                    }
                                />
                            ) : (
                                <label key={f.key}>
                                    {f.label}
                                    {f.required ? " *" : ""}
                                    {f.options ? (
                                        <Select
                                            aria-label={f.label}
                                            value={values[f.key] || ""}
                                            required={f.required}
                                            onChange={(value) =>
                                                setValues({
                                                    ...values,
                                                    [f.key]: value,
                                                })
                                            }
                                        >
                                            {!values[f.key] && (
                                                <option value="">
                                                    Select…
                                                </option>
                                            )}
                                            {f.options.map(([value, label]) => (
                                                <option
                                                    key={value}
                                                    value={value}
                                                >
                                                    {label}
                                                </option>
                                            ))}
                                        </Select>
                                    ) : f.type === "textarea" ? (
                                        <textarea
                                            value={values[f.key] || ""}
                                            required={f.required}
                                            maxLength={f.max}
                                            onChange={(e) =>
                                                setValues({
                                                    ...values,
                                                    [f.key]: e.target.value,
                                                })
                                            }
                                        />
                                    ) : (
                                        <input
                                            type={f.type || "text"}
                                            required={f.required}
                                            maxLength={f.max}
                                            minLength={
                                                f.type === "password"
                                                    ? 8
                                                    : undefined
                                            }
                                            autoComplete={
                                                f.type === "password"
                                                    ? "new-password"
                                                    : "off"
                                            }
                                            value={values[f.key] || ""}
                                            onChange={(e) =>
                                                setValues({
                                                    ...values,
                                                    [f.key]: e.target.value,
                                                })
                                            }
                                        />
                                    )}
                                </label>
                            ),
                        )}
                    </fieldset>
                    <div className="management-actions">
                        <button type="button" disabled={busy} onClick={cancel}>
                            Cancel
                        </button>
                        <button
                            className="primary"
                            disabled={
                                busy ||
                                conflict ||
                                review ||
                                (Boolean(readPath) && !dirty) ||
                                fields.some(
                                    (f) => f.required && !values[f.key]?.trim(),
                                )
                            }
                        >
                            {busy ? "Saving…" : "Save"}
                        </button>
                    </div>
                </form>
            )}
            {!record && (
                <button disabled={busy} onClick={cancel}>
                    Cancel
                </button>
            )}
        </Modal>
    );
}

export type ActionSpec = {
    title: string;
    path: string;
    readPath: string;
    description: string;
    method?: string;
    parentPath?: string;
    reason?: boolean | "closed";
};
export function RecordAction({
    api,
    action,
    close,
    saved,
}: {
    api: Api;
    action: ActionSpec;
    close: () => void;
    saved: () => void;
}) {
    const [record, setRecord] = useState<RecordData | null>(null),
        [parent, setParent] = useState<RecordData | null>(null);
    const [error, setError] = useState<unknown>(null),
        [busy, setBusy] = useState(false),
        [revision, setRevision] = useState(0),
        [reason, setReason] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        setRecord(null);
        setError(null);
        Promise.all([
            api<{ data: RecordData }>(action.readPath, {
                signal: controller.signal,
            }),
            action.parentPath
                ? api<{ data: RecordData }>(action.parentPath, {
                      signal: controller.signal,
                  })
                : Promise.resolve(null),
        ])
            .then(([r, p]) => {
                if (!controller.signal.aborted) {
                    setRecord(r.data);
                    setParent(p?.data || null);
                }
            })
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            });
        return () => controller.abort();
    }, [api, action.readPath, action.parentPath, revision]);
    const conflict = error instanceof ApiError && error.status === 409;
    const needsReason =
        action.reason === true ||
        (action.reason === "closed" && record?.status === "closed");
    return (
        <Modal
            title={action.title}
            close={() => {
                if (!busy) close();
            }}
        >
            <Validation error={error} />
            <p>{action.description}</p>
            {record && (
                <p>
                    <strong>
                        {text(
                            record.name || record.subject || record.body,
                        ).slice(0, 200)}
                    </strong>
                </p>
            )}
            {!record && !error && <p role="status">Loading current record…</p>}
            {needsReason && (
                <label>
                    Reopening reason
                    <textarea
                        maxLength={2000}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                    />
                </label>
            )}
            {needsReason && (
                <p>
                    The closed ticket will reopen as In Progress before
                    assignment is removed.
                </p>
            )}
            {Boolean(error) && (
                <button
                    disabled={busy}
                    onClick={() => setRevision((n) => n + 1)}
                >
                    Reload current record
                </button>
            )}
            <div className="management-actions">
                <button disabled={busy} onClick={close}>
                    Cancel
                </button>
                <button
                    className="primary"
                    disabled={
                        busy ||
                        !record ||
                        conflict ||
                        (needsReason && !reason.trim())
                    }
                    onClick={async () => {
                        if (!record || busy) return;
                        setBusy(true);
                        setError(null);
                        try {
                            await api(
                                action.path,
                                json(
                                    {
                                        updated_at: record.updated_at,
                                        ...(parent
                                            ? {
                                                  client_updated_at:
                                                      parent.updated_at,
                                              }
                                            : {}),
                                        ...(needsReason
                                            ? { reopen_reason: reason.trim() }
                                            : {}),
                                    },
                                    action.method || "POST",
                                ),
                            );
                            saved();
                        } catch (e) {
                            setError(e);
                        } finally {
                            setBusy(false);
                        }
                    }}
                >
                    {busy ? "Saving…" : action.title}
                </button>
            </div>
        </Modal>
    );
}

export function useCollection<T>(api: Api, path: string, revision = 0) {
    const [result, setResult] = useState<Page<T> | null>(null),
        [error, setError] = useState<unknown>(null);
    useEffect(() => {
        const controller = new AbortController();
        setResult(null);
        setError(null);
        api<Page<T>>(path, { signal: controller.signal })
            .then((r) => {
                if (!controller.signal.aborted) setResult(r);
            })
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            });
        return () => controller.abort();
    }, [api, path, revision]);
    return { result, error };
}
export function CollectionState({
    result,
    error,
    retry,
}: {
    result: Page<unknown> | null;
    error: unknown;
    retry: () => void;
}) {
    return (
        <>
            <ErrorNotice error={error} />
            {error ? (
                <button onClick={retry}>Retry</button>
            ) : !result ? (
                <p role="status">Loading…</p>
            ) : result.data.length === 0 ? (
                <p>No records found.</p>
            ) : null}
        </>
    );
}
export { Pagination };
