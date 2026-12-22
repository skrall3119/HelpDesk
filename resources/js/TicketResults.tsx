import type { ReactNode } from "react";
import { boardStatuses, number, statuses, time } from "./tickets";
import type { Layout, Named, Ticket } from "./tickets";
import { Badge } from "./ui";

export function TicketResults({
    tickets,
    layout,
    statusFilter,
    people,
    selected,
    open,
    detail,
}: {
    tickets: Ticket[];
    layout: Layout;
    statusFilter: string | null;
    people: Record<string, Named>;
    selected: string | null;
    open: (id: string) => void;
    detail: ReactNode;
}) {
    const clientName = (t: Ticket) => t.client_name || `Client #${t.client_id}`;
    const assigneeName = (t: Ticket) =>
        t.assigned_user_id
            ? people[t.assigned_user_id]?.name ||
              `Employee #${t.assigned_user_id}`
            : "Unassigned";
    function card(t: Ticket) {
        return (
            <button
                data-ticket-id={t.id}
                className={`ticket-card ${selected === t.id ? "selected" : ""}`}
                key={t.id}
                onClick={() => open(t.id)}
                aria-pressed={selected === t.id}
            >
                <span className="eyebrow">{number(t)}</span>
                <strong>{t.subject}</strong>
                <span>{clientName(t)}</span>
                <div className="badge-row">
                    <Badge value={t.status} />
                    <Badge value={t.priority} />
                </div>
                <small>{assigneeName(t)}</small>
            </button>
        );
    }

    if (layout === "inbox")
        return (
            <div className="inbox">
                <section className="inbox-queue" aria-label="Ticket queue">
                    {tickets.map(card)}
                    {!tickets.length && (
                        <p className="empty">No matching tickets.</p>
                    )}
                </section>
                {detail || (
                    <section className="panel empty">
                        <h2>Select a ticket</h2>
                    </section>
                )}
            </div>
        );
    if (selected) return detail;
    if (!tickets.length)
        return (
            <section className="panel empty">
                <h2>No matching tickets</h2>
                <p>Try another search or clear your filters.</p>
            </section>
        );
    if (layout === "table")
        return (
            <div className="table-wrap panel">
                <table>
                    <caption className="sr-only">
                        Tickets matching the current filters
                    </caption>
                    <thead>
                        <tr>
                            <th>Ticket / subject</th>
                            <th>Client</th>
                            <th>Status</th>
                            <th>Priority</th>
                            <th>Assignee</th>
                            <th>Updated</th>
                        </tr>
                    </thead>
                    <tbody>
                        {tickets.map((t) => (
                            <tr key={t.id}>
                                <td>
                                    <button
                                        data-ticket-id={t.id}
                                        className="ticket-link"
                                        onClick={() => open(t.id)}
                                    >
                                        <span>{number(t)}</span>
                                        <strong>{t.subject}</strong>
                                    </button>
                                </td>
                                <td>{clientName(t)}</td>
                                <td>
                                    <Badge value={t.status} />
                                </td>
                                <td>
                                    <Badge value={t.priority} />
                                </td>
                                <td>{assigneeName(t)}</td>
                                <td>
                                    <time dateTime={t.updated_at}>
                                        {time(t.updated_at)}
                                    </time>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
    return (
        <>
            <p className="board-note">
                Board shows this page of results. Open a card to change status
                or assignment.
            </p>
            <div className="board">
                {boardStatuses(statusFilter).map((status) => {
                    const column = tickets.filter(
                        (ticket) => ticket.status === status,
                    );
                    return (
                        <section
                            className="board-column"
                            key={status}
                            aria-label={statuses[status]}
                        >
                            <h2>
                                <Badge value={status} />
                                <span>{column.length} on this page</span>
                            </h2>
                            {column.map(card)}
                            {!column.length && (
                                <p className="empty">No tickets on this page</p>
                            )}
                        </section>
                    );
                })}
            </div>
        </>
    );
}
