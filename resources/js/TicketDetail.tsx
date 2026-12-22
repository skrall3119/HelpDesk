import { Select } from "./SearchableSelect";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, json } from "./api";
import type { Api } from "./api";
import { Badge, ErrorNotice, Lookup, Pagination } from "./ui";
import { number, statuses, time, transitions } from "./tickets";
import type { Detail, Named, Page, Status } from "./tickets";
import { CommentActions, TicketActions } from "./TicketManagement";

type Comment = {
    id: string;
    user_id: string;
    body: string;
    created_at: string;
};
type Activity = {
    id: string;
    user_id: string;
    activity_type: string;
    status_reason: string | null;
    created_at: string;
    old_values: Record<string, unknown> | null;
    new_values: Record<string, unknown>;
};
export function TicketDetail({
    id,
    api,
    capabilities,
    people,
    changed,
    close,
    body,
    setBody,
    userId,
    deleted = false,
}: {
    id: string;
    api: Api;
    capabilities: string[];
    people: Record<string, Named>;
    changed: () => void;
    close: () => void;
    body: string;
    setBody: (body: string) => void;
    userId: string;
    deleted?: boolean;
}) {
    const [ticket, setTicket] = useState<Detail | null>(null),
        [error, setError] = useState<unknown>(null),
        [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0),
        [tab, setTab] = useState("comments"),
        [page, setPage] = useState(1);
    const [timeline, setTimeline] = useState<Page<Comment | Activity> | null>(
            null,
        ),
        [timelineError, setTimelineError] = useState<unknown>(null);
    const [status, setStatus] = useState<Status | "">(""),
        [reason, setReason] = useState(""),
        [assignee, setAssignee] = useState(""),
        [notice, setNotice] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        setError(null);
        api<{ data: Detail }>(
            `${deleted ? "/deleted-tickets" : "/tickets"}/${id}`,
            { signal: controller.signal },
        )
            .then((r) => setTicket(r.data))
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            });
        return () => controller.abort();
    }, [id, api, revision, deleted]);
    useEffect(() => {
        const controller = new AbortController();
        setTimeline(null);
        setTimelineError(null);
        api<Page<Comment | Activity>>(
            `/tickets/${id}/${tab === "deleted-comments" ? "comments" : tab}?page=${page}${tab === "deleted-comments" ? "&deleted=1" : ""}${deleted ? "&deleted_ticket=1" : ""}`,
            {
                signal: controller.signal,
            },
        )
            .then(setTimeline)
            .catch((e) => {
                if (!controller.signal.aborted) setTimelineError(e);
            });
        return () => controller.abort();
    }, [id, api, tab, page, revision, deleted]);
    async function mutate(
        path: string,
        payload: unknown,
        done: () => void = () => {},
    ) {
        setBusy(true);
        setError(null);
        setNotice("");
        try {
            await api(path, json(payload));
            done();
            setRevision((x) => x + 1);
            changed();
            setNotice("Saved successfully.");
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    }
    const conflict = error instanceof ApiError && error.status === 409;
    const fieldErrors =
        error instanceof ApiError ? Object.entries(error.errors) : [];
    const can = (name: string) => !deleted && capabilities.includes(name);
    return (
        <section
            className="detail panel"
            aria-label="Ticket detail"
            aria-busy={busy}
        >
            <div className="detail-top">
                <button onClick={close}>← Back to tickets</button>
                <button
                    disabled={busy}
                    onClick={() => {
                        setRevision((x) => x + 1);
                        setStatus("");
                    }}
                >
                    Reload ticket
                </button>
            </div>
            <ErrorNotice error={error} />
            {fieldErrors.map(([field, messages]) => (
                <p className="field-error" key={field}>
                    {field}: {messages.join(" ")}
                </p>
            ))}
            {conflict && (
                <p>
                    Your input is preserved. Use Reload ticket to review the
                    current version before submitting again.
                </p>
            )}
            <p className="save-notice" role="status">
                {notice}
            </p>
            {!ticket ? (
                <p role="status">
                    {error ? "Ticket could not be loaded." : "Loading ticket…"}
                </p>
            ) : (
                <>
                    <span className="eyebrow">{number(ticket)}</span>
                    <h2>{ticket.subject}</h2>
                    <TicketActions
                        api={api}
                        ticket={ticket}
                        capabilities={capabilities}
                        deleted={deleted}
                        changed={() => {
                            setRevision((x) => x + 1);
                            changed();
                        }}
                        close={close}
                    />
                    <div className="detail-grid">
                        <div className="investigation">
                            <div className="badge-row">
                                <Badge value={ticket.status} />
                                <Badge value={ticket.priority} />
                                <span>
                                    {ticket.assigned_user_id
                                        ? people[ticket.assigned_user_id]
                                              ?.name ||
                                          `Employee #${ticket.assigned_user_id}`
                                        : "Unassigned"}
                                </span>
                            </div>
                            <h3>Description</h3>
                            <p className="plain-text">{ticket.description}</p>
                            <div className="tabs" aria-label="Ticket history">
                                {[
                                    "comments",
                                    "activity",
                                    ...(capabilities.includes(
                                        "comments.moderate",
                                    )
                                        ? ["deleted-comments"]
                                        : []),
                                ].map((value) => (
                                    <button
                                        key={value}
                                        aria-pressed={tab === value}
                                        onClick={() => {
                                            setTab(value);
                                            setPage(1);
                                        }}
                                    >
                                        {value === "comments"
                                            ? "Internal comments"
                                            : value === "activity"
                                              ? "Activity"
                                              : "Deleted comments"}
                                    </button>
                                ))}
                            </div>
                            <ErrorNotice error={timelineError} />
                            {!timeline && !timelineError && (
                                <p role="status">Loading history…</p>
                            )}
                            {timeline?.data.length === 0 && (
                                <p className="empty">No {tab} yet.</p>
                            )}
                            <div className="timeline">
                                {timeline?.data.map((entry) => (
                                    <article key={entry.id}>
                                        <div>
                                            <strong>
                                                {people[entry.user_id]?.name ||
                                                    `Employee #${entry.user_id}`}
                                            </strong>
                                            <time dateTime={entry.created_at}>
                                                {time(entry.created_at)}
                                            </time>
                                        </div>
                                        {"body" in entry ? (
                                            <>
                                                <p className="plain-text">
                                                    {entry.body}
                                                </p>
                                                <CommentActions
                                                    api={api}
                                                    ticketId={id}
                                                    comment={entry}
                                                    userId={userId}
                                                    capabilities={capabilities}
                                                    deletedTicket={deleted}
                                                    deletedComment={
                                                        tab ===
                                                        "deleted-comments"
                                                    }
                                                    changed={() =>
                                                        setRevision(
                                                            (x) => x + 1,
                                                        )
                                                    }
                                                />
                                            </>
                                        ) : (
                                            <>
                                                <p>
                                                    {entry.activity_type ===
                                                    "created"
                                                        ? "Created this ticket"
                                                        : "Updated this ticket"}
                                                </p>
                                                {entry.status_reason && (
                                                    <p className="plain-text">
                                                        {entry.status_reason}
                                                    </p>
                                                )}
                                                {entry.old_values && (
                                                    <dl className="changes">
                                                        {Object.keys(
                                                            entry.new_values,
                                                        )
                                                            .filter(
                                                                (key) =>
                                                                    ![
                                                                        "updated_at",
                                                                        "created_at",
                                                                    ].includes(
                                                                        key,
                                                                    ) &&
                                                                    JSON.stringify(
                                                                        entry
                                                                            .old_values?.[
                                                                            key
                                                                        ],
                                                                    ) !==
                                                                        JSON.stringify(
                                                                            entry
                                                                                .new_values[
                                                                                key
                                                                            ],
                                                                        ),
                                                            )
                                                            .map((key) => (
                                                                <div key={key}>
                                                                    <dt>
                                                                        {key.replaceAll(
                                                                            "_",
                                                                            " ",
                                                                        )}
                                                                    </dt>
                                                                    <dd className="plain-text">
                                                                        {String(
                                                                            entry
                                                                                .old_values?.[
                                                                                key
                                                                            ] ??
                                                                                "None",
                                                                        )}{" "}
                                                                        →{" "}
                                                                        {String(
                                                                            entry
                                                                                .new_values[
                                                                                key
                                                                            ] ??
                                                                                "None",
                                                                        )}
                                                                    </dd>
                                                                </div>
                                                            ))}
                                                    </dl>
                                                )}
                                            </>
                                        )}
                                    </article>
                                ))}
                            </div>
                            {timeline && timeline.meta.last_page > 1 && (
                                <Pagination
                                    meta={timeline.meta}
                                    onPage={setPage}
                                    busy={busy}
                                />
                            )}
                            {can("comments.write") && (
                                <form
                                    onSubmit={(e: FormEvent) => {
                                        e.preventDefault();
                                        void mutate(
                                            `/tickets/${id}/comments`,
                                            { body },
                                            () => {
                                                setBody("");
                                                setTab("comments");
                                                setPage(1);
                                            },
                                        );
                                    }}
                                >
                                    <label htmlFor="comment-body">
                                        Add internal comment
                                    </label>
                                    <textarea
                                        id="comment-body"
                                        required
                                        maxLength={20000}
                                        value={body}
                                        onChange={(e) =>
                                            setBody(e.target.value)
                                        }
                                        placeholder="Add an internal comment…"
                                    />
                                    <div className="form-footer">
                                        <small>
                                            Plain text · internal only
                                        </small>
                                        <button
                                            className="primary"
                                            disabled={busy || !body.trim()}
                                        >
                                            Save comment
                                        </button>
                                    </div>
                                </form>
                            )}
                        </div>
                        <aside className="ticket-properties">
                            <h3>Ticket details</h3>
                            <dl>
                                <dt>Client</dt>
                                <dd>
                                    {ticket.client?.name ||
                                        `Client #${ticket.client_id}`}
                                    {ticket.client?.active === false &&
                                        " (inactive)"}
                                </dd>
                                <dt>Current contact</dt>
                                <dd>
                                    {ticket.contact?.name || "Unavailable"}
                                    {ticket.contact?.active === false &&
                                        " (inactive)"}
                                </dd>
                                <dt>Email</dt>
                                <dd>
                                    {ticket.contact?.email || "Not provided"}
                                </dd>
                                <dt>Phone</dt>
                                <dd>
                                    {ticket.contact?.phone || "Not provided"}
                                </dd>
                                <dt>Created</dt>
                                <dd>{time(ticket.created_at)}</dd>
                            </dl>
                            {!ticket.assigned_user_id &&
                                can("tickets.claim") && (
                                    <button
                                        className="primary"
                                        disabled={busy}
                                        onClick={() =>
                                            void mutate(
                                                `/tickets/${id}/claim`,
                                                {},
                                            )
                                        }
                                    >
                                        Claim ticket
                                    </button>
                                )}
                            {can("tickets.status") && (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        if (status)
                                            void mutate(
                                                `/tickets/${id}/status`,
                                                {
                                                    status,
                                                    updated_at:
                                                        ticket.updated_at,
                                                    ...(reason.trim()
                                                        ? { reason }
                                                        : {}),
                                                },
                                                () => {
                                                    setStatus("");
                                                    setReason("");
                                                },
                                            );
                                    }}
                                >
                                    <label htmlFor="next-status">
                                        Change status
                                    </label>
                                    <Select
                                        id="next-status"
                                        value={status}
                                        onChange={(value) =>
                                            setStatus(value as Status | "")
                                        }
                                    >
                                        <option value="">
                                            Choose next status
                                        </option>
                                        {transitions[ticket.status].map((s) => (
                                            <option
                                                key={s}
                                                value={s}
                                                disabled={
                                                    s === "closed" &&
                                                    !ticket.assigned_user_id
                                                }
                                            >
                                                {statuses[s]}
                                                {s === "closed" &&
                                                !ticket.assigned_user_id
                                                    ? " — assign first"
                                                    : ""}
                                            </option>
                                        ))}
                                    </Select>
                                    {status &&
                                        (status === "closed" ||
                                            status === "on_hold" ||
                                            ticket.status === "closed") && (
                                            <>
                                                <label htmlFor="status-reason">
                                                    {status === "closed"
                                                        ? "Closure note"
                                                        : "Reason"}
                                                </label>
                                                <textarea
                                                    id="status-reason"
                                                    required
                                                    maxLength={2000}
                                                    value={reason}
                                                    onChange={(e) =>
                                                        setReason(
                                                            e.target.value,
                                                        )
                                                    }
                                                />
                                            </>
                                        )}
                                    <button
                                        disabled={busy || !status || conflict}
                                    >
                                        Update status
                                    </button>
                                </form>
                            )}
                            {can("tickets.assign") && (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        void mutate(
                                            `/tickets/${id}/assignment`,
                                            {
                                                assigned_user_id: assignee,
                                                updated_at: ticket.updated_at,
                                            },
                                        );
                                    }}
                                >
                                    <Lookup
                                        api={api}
                                        path="/assignees"
                                        label="Assignee"
                                        value={assignee}
                                        onChange={setAssignee}
                                    />
                                    <button
                                        disabled={busy || !assignee || conflict}
                                    >
                                        Assign ticket
                                    </button>
                                </form>
                            )}
                        </aside>
                    </div>
                </>
            )}
        </section>
    );
}
