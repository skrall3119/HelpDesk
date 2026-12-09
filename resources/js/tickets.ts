export const statuses = {
    open: "Open",
    in_progress: "In Progress",
    waiting_on_client: "Waiting on Client",
    on_hold: "On Hold",
    closed: "Closed",
};
export type Status = keyof typeof statuses;
export const priorities = ["low", "normal", "high", "critical"] as const;
export type Layout = "table" | "inbox" | "board";
export type User = { id: string; name: string; email: string; role: string };
export type Named = {
    id: string;
    name: string;
    active?: boolean;
    email?: string | null;
    phone?: string | null;
};
export type Ticket = {
    id: string;
    ticket_number: string;
    subject: string;
    status: Status;
    priority: string;
    client_id: string;
    assigned_user_id: string | null;
    updated_at: string;
    created_at: string;
};
export type Detail = Ticket & {
    description: string;
    client: Named;
    contact: Named;
};
export type Page<T> = {
    data: T[];
    meta: {
        current_page: number;
        last_page: number;
        total: number;
        per_page: number;
    };
};
export const number = (ticket: Ticket) =>
    `CL-${ticket.ticket_number.padStart(6, "0")}`;
export const time = (value: string) =>
    new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    });
export const transitions: Record<Status, Status[]> = {
    open: ["in_progress", "waiting_on_client", "on_hold", "closed"],
    in_progress: ["waiting_on_client", "on_hold", "closed"],
    waiting_on_client: ["in_progress", "on_hold", "closed"],
    on_hold: ["in_progress", "waiting_on_client", "closed"],
    closed: ["in_progress"],
};
export function readQuery(search: string) {
    const source = new URLSearchParams(search);
    const clean = new URLSearchParams();
    const choices: Record<string, string[]> = {
        area: ["tickets", "clients", "employees", "settings", "platform"],
        ticket_view: ["live", "deleted"],
        layout: ["table", "inbox", "board"],
        view: ["all", "my", "unassigned"],
        status: [...Object.keys(statuses), "all"],
        priority: [...priorities],
        sort: ["newest", "oldest"],
    };
    for (const [key, values] of Object.entries(choices))
        if (values.includes(source.get(key) || ""))
            clean.set(key, source.get(key)!);
    for (const key of ["client_id", "assigned_user_id", "ticket"])
        if (/^[1-9][0-9]{0,18}$/.test(source.get(key) || ""))
            clean.set(key, source.get(key)!);
    const page = Number(source.get("page"));
    if (Number.isInteger(page) && page > 0 && page <= 1000000)
        clean.set("page", String(page));
    if (source.get("q")?.trim())
        clean.set("q", source.get("q")!.trim().slice(0, 255));
    return clean;
}
export function ticketQuery(params: URLSearchParams) {
    const query = new URLSearchParams(params);
    query.delete("layout");
    query.delete("area");
    query.delete("ticket");
    query.delete("ticket_view");
    query.set("per_page", "25");
    return query.toString();
}
export function boardStatuses(filter: string | null): Status[] {
    return filter === "all"
        ? (Object.keys(statuses) as Status[])
        : filter && filter in statuses
          ? [filter as Status]
          : ["open", "in_progress", "waiting_on_client"];
}
