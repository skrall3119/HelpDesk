import { useEffect, useState } from "react";
import type { Api } from "./api";
import {
    RecordForm,
    RecordAction,
    Modal,
    CollectionState,
    useCollection,
    Pagination,
    text,
} from "./management";
import type { ActionSpec, Field, RecordData } from "./management";
import { priorities, time, number } from "./tickets";
import type { Named, Ticket } from "./tickets";
import { TicketDetail } from "./TicketDetail";

const ticketFields: Field[] = [
    { key: "subject", label: "Subject", required: true, max: 255 },
    {
        key: "description",
        label: "Description",
        required: true,
        type: "textarea",
        max: 50000,
    },
    {
        key: "priority",
        label: "Priority",
        required: true,
        options: priorities.map((p) => [p, p[0].toUpperCase() + p.slice(1)]),
    },
    {
        key: "client_id",
        label: "Client",
        required: true,
        lookup: "/clients?active=1",
        clears: "contact_id",
    },
    {
        key: "contact_id",
        label: "Contact",
        required: true,
        lookup: (v) =>
            v.client_id ? `/clients/${v.client_id}/contacts?active=1` : "",
    },
];
export function TicketActions({
    api,
    ticket,
    capabilities,
    deleted,
    changed,
    close,
}: {
    api: Api;
    ticket: Ticket;
    capabilities: string[];
    deleted: boolean;
    changed: () => void;
    close: () => void;
}) {
    const [editing, setEditing] = useState(false),
        [action, setAction] = useState<ActionSpec | null>(null);
    const path = `/tickets/${ticket.id}`,
        can = (c: string) => capabilities.includes(c);
    return (
        <>
            <div className="management-actions">
                {deleted ? (
                    can("tickets.restore") && (
                        <button
                            onClick={() =>
                                setAction({
                                    title: "Restore ticket",
                                    path: `${path}/restore`,
                                    readPath: `/deleted-tickets/${ticket.id}`,
                                    description:
                                        "Return this ticket to the live views with its previous status, assignment, comments and history.",
                                })
                            }
                        >
                            Restore ticket
                        </button>
                    )
                ) : (
                    <>
                        {can("tickets.write") && (
                            <button onClick={() => setEditing(true)}>
                                Edit ticket
                            </button>
                        )}
                        {can("tickets.assign") && ticket.assigned_user_id && (
                            <button
                                onClick={() =>
                                    setAction({
                                        title: "Unassign ticket",
                                        path: `${path}/unassign`,
                                        readPath: path,
                                        reason: "closed",
                                        description:
                                            "Remove the current assignee. Closed tickets require a reopening reason.",
                                    })
                                }
                            >
                                Unassign ticket
                            </button>
                        )}
                        {can("tickets.delete") && (
                            <button
                                className="danger"
                                onClick={() =>
                                    setAction({
                                        title: "Delete ticket",
                                        path,
                                        readPath: path,
                                        method: "DELETE",
                                        description:
                                            "Move this ticket to Deleted. Its comments and activity are retained, and managers or administrators can restore it.",
                                    })
                                }
                            >
                                Delete ticket
                            </button>
                        )}
                    </>
                )}
            </div>
            {editing && (
                <RecordForm
                    api={api}
                    title="Edit ticket"
                    path={path}
                    readPath={path}
                    fields={ticketFields}
                    help="Changing the client requires selecting a contact for that client."
                    close={() => setEditing(false)}
                    saved={() => {
                        setEditing(false);
                        changed();
                    }}
                />
            )}
            {action && (
                <RecordAction
                    api={api}
                    action={action}
                    close={() => setAction(null)}
                    saved={() => {
                        const leave = deleted || action.method === "DELETE";
                        setAction(null);
                        changed();
                        if (leave) close();
                    }}
                />
            )}
        </>
    );
}

export function CommentActions({
    api,
    ticketId,
    comment,
    userId,
    capabilities,
    deletedTicket,
    deletedComment,
    changed,
}: {
    api: Api;
    ticketId: string;
    comment: { id: string; user_id: string };
    userId: string;
    capabilities: string[];
    deletedTicket: boolean;
    deletedComment: boolean;
    changed: () => void;
}) {
    const [editing, setEditing] = useState(false),
        [removing, setRemoving] = useState(false),
        [history, setHistory] = useState(false);
    const path = `/tickets/${ticketId}/comments/${comment.id}`;
    const flags = new URLSearchParams({
        ...(deletedTicket ? { deleted_ticket: "1" } : {}),
        ...(deletedComment ? { deleted: "1" } : {}),
    }).toString();
    const suffix = flags ? `?${flags}` : "";
    const live = !deletedTicket && !deletedComment;
    return (
        <>
            <div className="management-actions">
                {live &&
                    ((comment.user_id === userId &&
                        capabilities.includes("comments.write")) ||
                        capabilities.includes("comments.edit_any")) && (
                        <button onClick={() => setEditing(true)}>
                            Edit comment
                        </button>
                    )}
                <button onClick={() => setHistory(true)}>
                    Revision history
                </button>
                {live && capabilities.includes("comments.moderate") && (
                    <button
                        className="danger"
                        onClick={() => setRemoving(true)}
                    >
                        Delete comment
                    </button>
                )}
            </div>
            {editing && (
                <RecordForm
                    api={api}
                    title="Edit comment"
                    path={path}
                    readPath={path}
                    fields={[
                        {
                            key: "body",
                            label: "Comment",
                            required: true,
                            type: "textarea",
                            max: 20000,
                        },
                    ]}
                    close={() => setEditing(false)}
                    saved={() => {
                        setEditing(false);
                        changed();
                    }}
                />
            )}
            {removing && (
                <RecordAction
                    api={api}
                    action={{
                        title: "Delete comment",
                        path,
                        readPath: path,
                        method: "DELETE",
                        description:
                            "Remove this comment from the normal timeline. Its text and revisions remain available to managers and administrators. Deleted comments cannot be restored through the API.",
                    }}
                    close={() => setRemoving(false)}
                    saved={() => {
                        setRemoving(false);
                        changed();
                    }}
                />
            )}
            {history && (
                <Revisions
                    api={api}
                    path={`${path}/revisions${suffix}`}
                    close={() => setHistory(false)}
                />
            )}
        </>
    );
}
function Revisions({
    api,
    path,
    close,
}: {
    api: Api;
    path: string;
    close: () => void;
}) {
    const [page, setPage] = useState(1),
        [revision, setRevision] = useState(0);
    const { result, error } = useCollection<RecordData>(
        api,
        `${path}${path.includes("?") ? "&" : "?"}page=${page}`,
        revision,
    );
    return (
        <Modal title="Comment revision history" close={close}>
            <p>
                Previous versions, oldest first. The current text appears in the
                ticket timeline.
            </p>
            <CollectionState
                result={result}
                error={error}
                retry={() => setRevision((n) => n + 1)}
            />
            {result?.data.map((row) => (
                <article key={text(row.id)} className="contact-card">
                    <p>
                        Employee #{text(row.editor_user_id)} ·{" "}
                        {time(text(row.created_at))}
                    </p>
                    <p className="plain-text">{text(row.body)}</p>
                </article>
            ))}
            {result && <Pagination meta={result.meta} onPage={setPage} />}
            <button onClick={close}>Close</button>
        </Modal>
    );
}

export function DeletedTickets({
    clientId,
    api,
    capabilities,
    people,
    userId,
    changed,
}: {
    clientId: string;
    api: Api;
    capabilities: string[];
    people: Record<string, Named>;
    userId: string;
    changed: () => void;
}) {
    const [page, setPage] = useState(1),
        [revision, setRevision] = useState(0),
        [selected, setSelected] = useState<string | null>(null);
    const { result, error } = useCollection<Ticket & { deleted_at: string }>(
        api,
        `/deleted-tickets?client_id=${encodeURIComponent(clientId)}&page=${page}`,
        revision,
    );
    useEffect(() => {
        document.getElementById("deleted-tickets-content")?.focus();
    }, []);
    return (
        <section
            id="deleted-tickets-content"
            tabIndex={-1}
            aria-label="Deleted tickets"
        >
            <h2>Deleted tickets</h2>
            {selected ? (
                <TicketDetail
                    key={selected}
                    id={selected}
                    api={api}
                    capabilities={capabilities}
                    people={people}
                    userId={userId}
                    deleted
                    changed={() => {
                        setRevision((n) => n + 1);
                        changed();
                    }}
                    close={() => setSelected(null)}
                    body=""
                    setBody={() => {}}
                />
            ) : (
                <>
                    <CollectionState
                        result={result}
                        error={error}
                        retry={() => setRevision((n) => n + 1)}
                    />
                    <div className="management-list">
                        {result?.data.map((row) => (
                            <article
                                key={row.id}
                                className="panel management-card"
                            >
                                <button onClick={() => setSelected(row.id)}>
                                    {number(row)} · {row.subject}
                                </button>
                                <p>Deleted {time(row.deleted_at)}</p>
                            </article>
                        ))}
                    </div>
                    {result && (
                        <Pagination meta={result.meta} onPage={setPage} />
                    )}
                </>
            )}
        </section>
    );
}
