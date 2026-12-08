import { Select } from "./SearchableSelect";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Api } from "./api";
import { ApiError, json } from "./api";
import type { Named, Page } from "./tickets";
import { ErrorNotice, Pagination } from "./ui";
import { ClientActions, ContactActions } from "./ClientManagement";

type Client = Named & {
    client_type: "business" | "individual";
    email: string | null;
    phone: string | null;
    address_line_1: string | null;
    address_line_2: string | null;
    city: string | null;
    state: string | null;
    postal_code: string | null;
    country: string | null;
};
type Contact = Named & { is_primary: boolean; job_title: string | null };

export function Clients({
    api,
    active,
    canCreate,
    canCreateTicket,
    canLifecycle = false,
    deletedTickets,
    createTicket,
}: {
    api: Api;
    active: boolean;
    canCreate: boolean;
    canCreateTicket: boolean;
    canLifecycle?: boolean;
    deletedTickets?: (clientId: string) => ReactNode;
    createTicket: (client: string) => void;
}) {
    const [creating, setCreating] = useState(false),
        [selected, setSelected] = useState<Client | null>(null);
    const [search, setSearch] = useState(""),
        [type, setType] = useState(""),
        [status, setStatus] = useState("1"),
        [page, setPage] = useState(1);
    const [result, setResult] = useState<Page<Client> | null>(null),
        [error, setError] = useState<unknown>(null),
        [revision, setRevision] = useState(0),
        [saved, setSaved] = useState(false);
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        if (active) heading.current?.focus();
    }, [active, creating, selected]);
    useEffect(() => {
        if (!active || creating || selected) return;
        const controller = new AbortController();
        setResult(null);
        setError(null);
        const timer = setTimeout(() => {
            const query = new URLSearchParams({
                page: String(page),
                per_page: "25",
            });
            if (search.trim()) query.set("q", search.trim());
            if (type) query.set("client_type", type);
            if (status) query.set("active", status);
            api<Page<Client>>(`/clients?${query}`, {
                signal: controller.signal,
            })
                .then(setResult)
                .catch((e) => {
                    if (!controller.signal.aborted) setError(e);
                });
        }, 250);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [api, active, creating, selected, search, type, status, page, revision]);
    return (
        <div id="clients-content" tabIndex={-1}>
            <header className="workspace-header">
                <div>
                    <h1 ref={heading} tabIndex={-1}>
                        {creating
                            ? "Add client"
                            : selected
                              ? selected.name
                              : "Clients"}
                    </h1>
                </div>
                {!creating && !selected && canCreate && (
                    <button
                        className="primary"
                        onClick={() => {
                            setSaved(false);
                            setCreating(true);
                        }}
                    >
                        ＋ Add client
                    </button>
                )}
            </header>
            {creating ? (
                <NewClient
                    api={api}
                    cancel={() => setCreating(false)}
                    created={(client) => {
                        setCreating(false);
                        setSelected(client);
                        setSaved(true);
                        setRevision((x) => x + 1);
                    }}
                />
            ) : selected ? (
                <>
                    <button
                        className="client-back"
                        onClick={() => {
                            setSelected(null);
                            setSaved(false);
                        }}
                    >
                        ← Back to clients
                    </button>
                    {saved && (
                        <p className="success-banner" role="status">
                            Client and primary contact created successfully.
                        </p>
                    )}
                    <ClientDetails
                        key={selected.id}
                        client={selected}
                        api={api}
                        writable={canCreate}
                        lifecycle={canLifecycle}
                        updated={setSelected}
                        canCreateTicket={canCreateTicket}
                        createTicket={createTicket}
                        deletedTickets={deletedTickets}
                    />
                </>
            ) : (
                <>
                    <section className="filters" aria-label="Client filters">
                        <label className="search">
                            Search clients
                            <input
                                type="search"
                                value={search}
                                maxLength={255}
                                placeholder="Search by client name…"
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                }}
                            />
                        </label>
                        <label>
                            Client type
                            <Select
                                aria-label="Filter client type"
                                value={type}
                                onChange={(value) => {
                                    setType(value);
                                    setPage(1);
                                }}
                            >
                                <option value="">All types</option>
                                <option value="business">Business</option>
                                <option value="individual">Individual</option>
                            </Select>
                        </label>
                        <label>
                            Status
                            <Select
                                aria-label="Filter client status"
                                value={status}
                                onChange={(value) => {
                                    setStatus(value);
                                    setPage(1);
                                }}
                            >
                                <option value="1">Active</option>
                                <option value="0">Inactive</option>
                                <option value="">All clients</option>
                            </Select>
                        </label>
                        <button
                            onClick={() => {
                                setSearch("");
                                setType("");
                                setStatus("1");
                                setPage(1);
                            }}
                        >
                            Clear filters
                        </button>
                        <button onClick={() => setRevision((x) => x + 1)}>
                            Refresh clients
                        </button>
                    </section>
                    <ErrorNotice error={error} />
                    {!result && !error && (
                        <div className="panel empty" role="status">
                            Loading clients…
                        </div>
                    )}
                    {result &&
                        (result.data.length ? (
                            <>
                                <div className="panel table-wrap">
                                    <table>
                                        <caption className="sr-only">
                                            Client directory
                                        </caption>
                                        <thead>
                                            <tr>
                                                <th>Client</th>
                                                <th>Type</th>
                                                <th>General email</th>
                                                <th>Phone</th>
                                                <th>Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {result.data.map((client) => (
                                                <tr key={client.id}>
                                                    <td>
                                                        <button
                                                            className="ticket-link"
                                                            onClick={() => {
                                                                setSaved(false);
                                                                setSelected(
                                                                    client,
                                                                );
                                                            }}
                                                        >
                                                            <strong>
                                                                {client.name}
                                                            </strong>
                                                        </button>
                                                    </td>
                                                    <td className="capitalize">
                                                        {client.client_type}
                                                    </td>
                                                    <td>
                                                        {client.email || "—"}
                                                    </td>
                                                    <td>
                                                        {client.phone || "—"}
                                                    </td>
                                                    <td>
                                                        <span className="badge">
                                                            {client.active
                                                                ? "Active"
                                                                : "Inactive"}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <Pagination
                                    meta={result.meta}
                                    onPage={setPage}
                                />
                            </>
                        ) : (
                            <section className="panel empty">
                                <h2>No clients found</h2>
                                <p>
                                    {search || type || status !== "1"
                                        ? "Try another search or clear your filters."
                                        : "Add your first client and primary contact to start creating tickets."}
                                </p>
                                {canCreate && (
                                    <button
                                        className="primary"
                                        onClick={() => setCreating(true)}
                                    >
                                        Add client
                                    </button>
                                )}
                            </section>
                        ))}
                </>
            )}
        </div>
    );
}

function ClientDetails({
    deletedTickets,
    client,
    api,
    canCreateTicket,
    createTicket,
    writable,
    lifecycle,
    updated,
}: {
    deletedTickets?: (clientId: string) => ReactNode;
    client: Client;
    api: Api;
    canCreateTicket: boolean;
    createTicket: (id: string) => void;
    writable: boolean;
    lifecycle: boolean;
    updated: (client: Client) => void;
}) {
    const [showDeleted, setShowDeleted] = useState(false);
    const deletedButton = useRef<HTMLButtonElement>(null);
    const [contacts, setContacts] = useState<Page<Contact> | null>(null),
        [error, setError] = useState<unknown>(null),
        [page, setPage] = useState(1),
        [revision, setRevision] = useState(0);
    const [filter, setFilter] = useState("");
    const [refreshError, setRefreshError] = useState<unknown>(null);
    async function refresh() {
        setRefreshError(null);
        setRevision((x) => x + 1);
        try {
            const result = await api<{ data: Client }>(`/clients/${client.id}`);
            updated(result.data);
        } catch (e) {
            setRefreshError(e);
        }
    }
    useEffect(() => {
        const controller = new AbortController();
        setContacts(null);
        setError(null);
        api<Page<Contact>>(
            `/clients/${client.id}/contacts?page=${page}${filter ? `&active=${filter}` : ""}`,
            {
                signal: controller.signal,
            },
        )
            .then(setContacts)
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            });
        return () => controller.abort();
    }, [api, client.id, page, revision, filter]);
    if (showDeleted && deletedTickets)
        return (
            <>
                <button
                    onClick={() => {
                        setShowDeleted(false);
                        requestAnimationFrame(() =>
                            deletedButton.current?.focus(),
                        );
                    }}
                >
                    Back to client details
                </button>
                {deletedTickets(client.id)}
            </>
        );
    return (
        <div className="client-detail-grid">
            <section className="panel client-section">
                <div className="badge-row">
                    <span className="badge">{client.client_type}</span>
                    <span className="badge">
                        {client.active ? "Active" : "Inactive"}
                    </span>
                </div>
                <h2>Client details</h2>
                <ErrorNotice error={refreshError} />
                {Boolean(refreshError) && (
                    <button onClick={() => void refresh()}>
                        Reload client
                    </button>
                )}
                <ClientActions
                    api={api}
                    client={client}
                    writable={writable}
                    lifecycle={lifecycle}
                    changed={() => void refresh()}
                />
                <dl className="client-facts">
                    <dt>General email</dt>
                    <dd>{client.email || "Not provided"}</dd>
                    <dt>General phone</dt>
                    <dd>{client.phone || "Not provided"}</dd>
                    <dt>Address</dt>
                    <dd className="plain-text">
                        {[
                            client.address_line_1,
                            client.address_line_2,
                            client.city,
                            client.state,
                            client.postal_code,
                            client.country,
                        ]
                            .filter(Boolean)
                            .join("\n") || "Not provided"}
                    </dd>
                </dl>
                {client.active && canCreateTicket && (
                    <button
                        className="primary"
                        onClick={() => createTicket(client.id)}
                    >
                        Create ticket for this client
                    </button>
                )}
                {deletedTickets && (
                    <div className="management-actions">
                        <button
                            ref={deletedButton}
                            onClick={() => setShowDeleted(true)}
                        >
                            View deleted tickets
                        </button>
                    </div>
                )}
            </section>
            <section className="panel client-section">
                <h2>Contacts</h2>
                <label>
                    Contact status
                    <Select
                        aria-label="Contact status"
                        value={filter}
                        onChange={(value) => {
                            setFilter(value);
                            setPage(1);
                        }}
                    >
                        <option value="">All contacts</option>
                        <option value="1">Active</option>
                        <option value="0">Inactive</option>
                    </Select>
                </label>
                <p className="muted">Contacts do not have login accounts.</p>
                <ErrorNotice error={error} />
                {error ? (
                    <button onClick={() => setRevision((x) => x + 1)}>
                        Retry contacts
                    </button>
                ) : !contacts ? (
                    <p role="status">Loading contacts…</p>
                ) : (
                    <>
                        {contacts.data.map((contact) => (
                            <article className="contact-card" key={contact.id}>
                                <div className="badge-row">
                                    <strong>{contact.name}</strong>
                                    {contact.is_primary && (
                                        <span className="badge badge-in_progress">
                                            Primary contact
                                        </span>
                                    )}
                                    {contact.active === false && (
                                        <span className="badge">Inactive</span>
                                    )}
                                </div>
                                {contact.job_title && (
                                    <p>{contact.job_title}</p>
                                )}
                                <dl className="client-facts">
                                    <dt>Email</dt>
                                    <dd>{contact.email || "Not provided"}</dd>
                                    <dt>Phone</dt>
                                    <dd>{contact.phone || "Not provided"}</dd>
                                </dl>
                                <ContactActions
                                    api={api}
                                    clientId={client.id}
                                    contact={contact}
                                    writable={writable}
                                    lifecycle={lifecycle}
                                    changed={() => void refresh()}
                                />
                            </article>
                        ))}
                        {contacts.data.length === 0 && (
                            <p>No contacts found.</p>
                        )}
                        {contacts.meta.last_page > 1 && (
                            <Pagination meta={contacts.meta} onPage={setPage} />
                        )}
                    </>
                )}
            </section>
        </div>
    );
}

const initial = {
    name: "",
    client_type: "business",
    email: "",
    phone: "",
    address_line_1: "",
    address_line_2: "",
    city: "",
    state: "",
    postal_code: "",
    country: "",
    contact_name: "",
    contact_email: "",
    contact_phone: "",
    contact_job_title: "",
};
type Field = keyof typeof initial;
const contactKeys: Record<string, Field> = {
    "primary_contact.name": "contact_name",
    "primary_contact.email": "contact_email",
    "primary_contact.phone": "contact_phone",
    "primary_contact.job_title": "contact_job_title",
};

function NewClient({
    api,
    cancel,
    created,
}: {
    api: Api;
    cancel: () => void;
    created: (client: Client) => void;
}) {
    const [values, setValues] = useState(initial),
        [errors, setErrors] = useState<Record<string, string[]>>({}),
        [error, setError] = useState<unknown>(null),
        [busy, setBusy] = useState(false),
        [expanded, setExpanded] = useState(false);
    const submitting = useRef(false),
        summary = useRef<HTMLDivElement>(null);
    const dirty = Object.keys(initial).some(
        (key) => values[key as Field] !== initial[key as Field],
    );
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
        if (Object.keys(errors).length || error) summary.current?.focus();
    }, [errors, error]);
    const update = (key: Field, value: string) =>
        setValues((current) => ({ ...current, [key]: value }));
    const field = (
        key: Field,
        label: string,
        options: {
            required?: boolean;
            type?: string;
            max?: number;
            hint?: string;
            autoComplete?: string;
        } = {},
    ) => (
        <div className="client-field">
            <label htmlFor={`client-${key}`}>
                {label}
                {options.required ? " *" : ""}
            </label>
            <input
                id={`client-${key}`}
                name={key}
                value={values[key]}
                onChange={(e) => update(key, e.target.value)}
                type={options.type || "text"}
                maxLength={options.max || 255}
                required={options.required}
                autoComplete={options.autoComplete}
                aria-invalid={!!errors[key]}
                aria-describedby={
                    errors[key]
                        ? `error-${key}`
                        : options.hint
                          ? `hint-${key}`
                          : undefined
                }
            />
            {options.hint && <small id={`hint-${key}`}>{options.hint}</small>}
            {errors[key] && (
                <p id={`error-${key}`} className="field-error">
                    {errors[key].join(" ")}
                </p>
            )}
        </div>
    );
    return (
        <form
            className="client-form"
            onSubmit={async (e) => {
                e.preventDefault();
                if (submitting.current) return;
                const validation: Record<string, string[]> = {};
                if (!values.name.trim())
                    validation.name = ["Enter a client name."];
                if (!values.contact_name.trim())
                    validation.contact_name = [
                        "Enter the primary contact’s name.",
                    ];
                if (
                    !values.contact_email.trim() &&
                    !values.contact_phone.trim()
                )
                    validation.contact_email = [
                        "Provide an email address or phone number for the primary contact.",
                    ];
                setErrors(validation);
                setError(null);
                if (Object.keys(validation).length) return;
                submitting.current = true;
                setBusy(true);
                const optional = (value: string) => value.trim() || null;
                try {
                    const result = await api<{ data: Client }>(
                        "/clients",
                        json({
                            name: values.name.trim(),
                            client_type: values.client_type,
                            email: optional(values.email),
                            phone: optional(values.phone),
                            address_line_1: optional(values.address_line_1),
                            address_line_2: optional(values.address_line_2),
                            city: optional(values.city),
                            state: optional(values.state),
                            postal_code: optional(values.postal_code),
                            country: optional(values.country.toUpperCase()),
                            primary_contact: {
                                name: values.contact_name.trim(),
                                email: optional(values.contact_email),
                                phone: optional(values.contact_phone),
                                job_title: optional(values.contact_job_title),
                            },
                        }),
                    );
                    created(result.data);
                } catch (e) {
                    setError(e);
                    if (e instanceof ApiError) {
                        const mapped = Object.fromEntries(
                            Object.entries(e.errors).map(([key, messages]) => [
                                contactKeys[key] || key,
                                messages,
                            ]),
                        );
                        setErrors(mapped);
                        if (
                            Object.keys(mapped).some(
                                (key) =>
                                    ![
                                        "name",
                                        "client_type",
                                        "contact_name",
                                        "contact_email",
                                        "contact_phone",
                                        "contact_job_title",
                                    ].includes(key),
                            )
                        )
                            setExpanded(true);
                    }
                } finally {
                    submitting.current = false;
                    setBusy(false);
                }
            }}
        >
            <p className="muted">Fields marked * are required.</p>
            {(error || Object.keys(errors).length > 0) && (
                <div
                    ref={summary}
                    tabIndex={-1}
                    className="client-error-summary"
                >
                    <ErrorNotice error={error} />
                    {Object.keys(errors).length > 0 && (
                        <div role="alert">
                            <strong>Please check these fields:</strong>
                            <ul>
                                {Object.entries(errors).map(
                                    ([key, messages]) => (
                                        <li key={key}>
                                            <a href={`#client-${key}`}>
                                                {messages.join(" ")}
                                            </a>
                                        </li>
                                    ),
                                )}
                            </ul>
                        </div>
                    )}
                </div>
            )}
            <fieldset disabled={busy}>
                <div className="client-form-grid">
                    <section className="panel client-section">
                        <h2>Client details</h2>
                        <label htmlFor="client-client_type">
                            Client type *
                        </label>
                        <Select
                            id="client-client_type"
                            value={values.client_type}
                            onChange={(value) => update("client_type", value)}
                        >
                            <option value="business">Business</option>
                            <option value="individual">Individual</option>
                        </Select>
                        {field(
                            "name",
                            values.client_type === "business"
                                ? "Business name"
                                : "Client name",
                            { required: true, autoComplete: "organization" },
                        )}
                    </section>
                    <section className="panel client-section">
                        <h2>Primary contact</h2>
                        <p className="muted">
                            A contact name and at least one email or phone
                            number are required.
                        </p>
                        {field("contact_name", "Contact name", {
                            required: true,
                            autoComplete: "name",
                        })}
                        <div className="client-field-pair">
                            {field("contact_email", "Contact email", {
                                type: "email",
                                max: 254,
                                autoComplete: "email",
                            })}
                            {field("contact_phone", "Contact phone", {
                                type: "tel",
                                max: 50,
                                autoComplete: "tel",
                            })}
                        </div>
                        {field("contact_job_title", "Job title", {
                            autoComplete: "organization-title",
                        })}
                        <p className="form-note">
                            This creates a contact record, not a login account.
                        </p>
                    </section>
                </div>
                <details
                    className="panel client-section client-optional"
                    open={expanded}
                    onToggle={(e) => setExpanded(e.currentTarget.open)}
                >
                    <summary>
                        General contact details & address <span>Optional</span>
                    </summary>
                    <div className="client-field-pair">
                        {field("email", "General email", {
                            type: "email",
                            max: 254,
                        })}
                        {field("phone", "General phone", {
                            type: "tel",
                            max: 50,
                        })}
                    </div>
                    {field("address_line_1", "Address line 1", {
                        autoComplete: "address-line1",
                    })}
                    {field("address_line_2", "Address line 2", {
                        autoComplete: "address-line2",
                    })}
                    <div className="client-field-pair">
                        {field("city", "City", {
                            autoComplete: "address-level2",
                        })}
                        {field("state", "State / province", {
                            autoComplete: "address-level1",
                        })}
                    </div>
                    <div className="client-field-pair">
                        {field("postal_code", "Postal code", {
                            max: 32,
                            autoComplete: "postal-code",
                        })}
                        {field("country", "Country code", {
                            max: 2,
                            hint: "Two-letter country code, such as US, CA or GB.",
                            autoComplete: "country",
                        })}
                    </div>
                </details>
                <div className="client-save-bar">
                    <div>
                        <button
                            type="button"
                            onClick={() => {
                                if (
                                    !dirty ||
                                    window.confirm(
                                        "Discard this unsaved client?",
                                    )
                                )
                                    cancel();
                            }}
                        >
                            Cancel
                        </button>
                        <button className="primary" type="submit">
                            {busy ? "Creating client…" : "Create client"}
                        </button>
                    </div>
                </div>
            </fieldset>
        </form>
    );
}
