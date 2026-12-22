import { Select } from "./SearchableSelect";
import { priorities, statuses } from "./tickets";
import type { Layout } from "./tickets";

export function TicketFilters({
    params,
    layout,
    queryInput,
    setQueryInput,
    update,
    refresh,
    loading,
}: {
    params: URLSearchParams;
    layout: Layout;
    queryInput: string;
    setQueryInput: (value: string) => void;
    update: (changes: Record<string, string | null>) => void;
    refresh: () => void;
    loading: boolean;
}) {
    const scope = params.get("view") || "all";
    return (
        <>
            <div className="workspace-toolbar">
                <div className="tabs" aria-label="Ticket scope">
                    {[
                        ["all", "All tickets"],
                        ["my", "My tickets"],
                        ["unassigned", "Unassigned"],
                    ].map(([value, label]) => (
                        <button
                            key={value}
                            aria-pressed={scope === value}
                            onClick={() =>
                                update({
                                    view: value,
                                    page: null,
                                    ticket: null,
                                })
                            }
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <div className="view-switch" aria-label="Ticket layout">
                    {(["table", "inbox", "board"] as Layout[]).map((value) => (
                        <button
                            key={value}
                            aria-pressed={layout === value}
                            onClick={() => update({ layout: value })}
                        >
                            {value === "table"
                                ? "▤"
                                : value === "inbox"
                                  ? "◫"
                                  : "▥"}{" "}
                            <span>
                                {value[0].toUpperCase() + value.slice(1)}
                            </span>
                        </button>
                    ))}
                </div>
            </div>
            <section className="filters" aria-label="Ticket filters">
                <label className="search">
                    Search tickets
                    <input
                        type="search"
                        placeholder="Ticket number or keywords…"
                        maxLength={255}
                        value={queryInput}
                        onChange={(e) => setQueryInput(e.target.value)}
                    />
                </label>
                <label>
                    Status
                    <Select
                        aria-label="Status"
                        value={params.get("status") || ""}
                        onChange={(value) =>
                            update({
                                status: value,
                                page: null,
                                ticket: null,
                            })
                        }
                    >
                        <option value="">Active work</option>
                        <option value="all">All statuses</option>
                        {Object.entries(statuses).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </label>
                <label>
                    Priority
                    <Select
                        aria-label="Priority"
                        value={params.get("priority") || ""}
                        onChange={(value) =>
                            update({
                                priority: value,
                                page: null,
                                ticket: null,
                            })
                        }
                    >
                        <option value="">All priorities</option>
                        {priorities.map((p) => (
                            <option key={p}>{p}</option>
                        ))}
                    </Select>
                </label>
                <label>
                    Sort
                    <Select
                        aria-label="Sort"
                        value={params.get("sort") || "newest"}
                        onChange={(value) =>
                            update({
                                sort: value,
                                page: null,
                            })
                        }
                    >
                        <option value="newest">Newest first</option>
                        <option value="oldest">Oldest first</option>
                    </Select>
                </label>
                <button
                    onClick={() => {
                        setQueryInput("");
                        update({
                            q: null,
                            status: null,
                            priority: null,
                            client_id: null,
                            assigned_user_id: null,
                            page: null,
                            ticket: null,
                        });
                    }}
                >
                    Clear filters
                </button>
                <button onClick={refresh} disabled={loading}>
                    Refresh
                </button>
            </section>
        </>
    );
}
