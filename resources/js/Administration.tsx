import { useEffect, useState } from "react";
import { ErrorNotice } from "./ui";
import type { Api } from "./api";
import {
    CollectionState,
    Pagination,
    RecordAction,
    RecordForm,
    emailField,
    nameField,
    text,
    useCollection,
} from "./management";
import type { ActionSpec, Field, RecordData } from "./management";
import type { User } from "./tickets";

const employeeFields: Field[] = [
    nameField,
    { ...emailField, required: true },
    {
        key: "role",
        label: "Role",
        required: true,
        options: [
            ["technician", "Technician"],
            ["manager", "Manager"],
            ["administrator", "Administrator"],
        ],
    },
];
export function Employees({
    api,
    user,
    accountChanged,
}: {
    api: Api;
    user: User;
    accountChanged: () => void;
}) {
    const [view, setView] = useState("active"),
        [search, setSearch] = useState(""),
        [query, setQuery] = useState(""),
        [page, setPage] = useState(1),
        [revision, setRevision] = useState(0);
    const [editing, setEditing] = useState<RecordData | "new" | null>(null),
        [action, setAction] = useState<(ActionSpec & { id: string }) | null>(
            null,
        ),
        [notice, setNotice] = useState("");
    const params = new URLSearchParams({
        page: String(page),
        ...(view === "deleted"
            ? { deleted: "1" }
            : view !== "all"
              ? { active: view === "active" ? "1" : "0" }
              : {}),
        ...(query ? { q: query } : {}),
    });
    const { result, error } = useCollection<RecordData>(
        api,
        `/admin/users?${params}`,
        revision,
    );
    function done(id?: string) {
        setEditing(null);
        setAction(null);
        setRevision((n) => n + 1);
        setNotice("Employee saved.");
        if (id === user.id) accountChanged();
    }
    function lifecycle(
        row: RecordData,
        operation: string,
        title: string,
        description: string,
    ) {
        const path = `/admin/users/${row.id}`;
        setAction({
            id: text(row.id),
            title,
            description,
            readPath: `${path}${view === "deleted" ? "?deleted=1" : ""}`,
            path: operation === "delete" ? path : `${path}/${operation}`,
            method: operation === "delete" ? "DELETE" : "POST",
        });
    }
    return (
        <section id="employees-content" tabIndex={-1}>
            <header className="workspace-header">
                <h1>Employees</h1>
                <button className="primary" onClick={() => setEditing("new")}>
                    Add employee
                </button>
            </header>
            <div className="tabs" aria-label="Employee views">
                {[
                    ["active", "Active"],
                    ["inactive", "Inactive"],
                    ["all", "All employees"],
                    ["deleted", "Deleted"],
                ].map(([value, label]) => (
                    <button
                        key={value}
                        aria-pressed={view === value}
                        onClick={() => {
                            setView(value);
                            setPage(1);
                        }}
                    >
                        {label}
                    </button>
                ))}
            </div>
            <form
                className="management-filters"
                onSubmit={(e) => {
                    e.preventDefault();
                    setQuery(search.trim());
                    setPage(1);
                }}
            >
                <label>
                    Search employees
                    <input
                        maxLength={255}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </label>
                <button>Search</button>
            </form>
            <p role="status">{notice}</p>
            <CollectionState
                result={result}
                error={error}
                retry={() => setRevision((n) => n + 1)}
            />
            <div className="management-list">
                {result?.data.map((row) => (
                    <article
                        className="panel management-card"
                        key={text(row.id)}
                    >
                        <h2>
                            {text(row.name)}
                            {row.id === user.id ? " (you)" : ""}
                        </h2>
                        <p>{text(row.email)}</p>
                        <div className="badge-row">
                            <span className="badge">{text(row.role)}</span>
                            <span className="badge">
                                {row.deleted_at
                                    ? "Deleted"
                                    : row.active
                                      ? "Active"
                                      : "Inactive"}
                            </span>
                        </div>
                        <div className="management-actions">
                            {view === "deleted" ? (
                                <button
                                    onClick={() =>
                                        lifecycle(
                                            row,
                                            "restore",
                                            "Restore employee",
                                            "Restore this employee as inactive. Activate the account separately when access should resume.",
                                        )
                                    }
                                >
                                    Restore employee
                                </button>
                            ) : (
                                <>
                                    <button onClick={() => setEditing(row)}>
                                        Edit employee
                                    </button>
                                    <button
                                        onClick={() =>
                                            lifecycle(
                                                row,
                                                row.active
                                                    ? "deactivate"
                                                    : "activate",
                                                row.active
                                                    ? "Deactivate employee"
                                                    : "Activate employee",
                                                row.active
                                                    ? "Revoke sign-in access and existing sessions. Ticket assignments and attribution are preserved."
                                                    : "Allow this employee to sign in again.",
                                            )
                                        }
                                    >
                                        {row.active
                                            ? "Deactivate employee"
                                            : "Activate employee"}
                                    </button>
                                    <button
                                        className="danger"
                                        onClick={() =>
                                            lifecycle(
                                                row,
                                                "delete",
                                                "Delete employee",
                                                "Move this employee to Deleted and revoke their sessions. Their history and reserved email are retained.",
                                            )
                                        }
                                    >
                                        Delete employee
                                    </button>
                                </>
                            )}
                        </div>
                    </article>
                ))}
            </div>
            {result && <Pagination meta={result.meta} onPage={setPage} />}
            {editing && (
                <RecordForm
                    api={api}
                    path={
                        editing === "new"
                            ? "/admin/users"
                            : `/admin/users/${editing.id}`
                    }
                    readPath={
                        editing === "new"
                            ? undefined
                            : `/admin/users/${editing.id}`
                    }
                    title={editing === "new" ? "Add employee" : "Edit employee"}
                    fields={
                        editing === "new"
                            ? [
                                  ...employeeFields,
                                  {
                                      key: "password",
                                      label: "Initial password",
                                      type: "password",
                                      required: true,
                                  },
                              ]
                            : employeeFields
                    }
                    defaults={{ role: "technician" }}
                    help={
                        editing === "new"
                            ? "Provide an initial password of at least 8 characters (maximum 72 UTF-8 bytes). Setup emails and password reset are not available yet."
                            : "Role changes apply to account permissions. The last active administrator must remain active."
                    }
                    close={() => setEditing(null)}
                    saved={(row) => done(row.id)}
                />
            )}
            {action && (
                <RecordAction
                    api={api}
                    action={action}
                    close={() => setAction(null)}
                    saved={() => done(action.id)}
                />
            )}
        </section>
    );
}

export function Settings({ api }: { api: Api }) {
    const [editing, setEditing] = useState(false),
        [notice, setNotice] = useState("");
    const [record, setRecord] = useState<RecordData | null>(null),
        [error, setError] = useState<unknown>(null),
        [revision, setRevision] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        setError(null);
        api<{ data: RecordData }>("/admin/settings", {
            signal: controller.signal,
        })
            .then((r) => {
                if (!controller.signal.aborted) setRecord(r.data);
            })
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            });
        return () => controller.abort();
    }, [api, revision]);
    return (
        <section id="settings-content" tabIndex={-1}>
            <header className="workspace-header">
                <h1>Organization settings</h1>
            </header>
            <section className="panel management-card">
                <h2>Display name</h2>
                <ErrorNotice error={error} />
                {error ? (
                    <button onClick={() => setRevision((n) => n + 1)}>
                        Retry
                    </button>
                ) : record ? (
                    <p>{text(record.name)}</p>
                ) : (
                    <p role="status">Loading…</p>
                )}
                <button onClick={() => setEditing(true)}>
                    Edit display name
                </button>
                <p role="status">{notice}</p>
            </section>
            {editing && (
                <RecordForm
                    api={api}
                    path="/admin/settings"
                    readPath="/admin/settings"
                    title="Organization display name"
                    fields={[{ ...nameField, label: "Display name" }]}
                    close={() => setEditing(false)}
                    saved={(row) => {
                        setEditing(false);
                        setRecord(row);
                        setNotice(`Display name saved: ${text(row.name)}`);
                    }}
                />
            )}
        </section>
    );
}
