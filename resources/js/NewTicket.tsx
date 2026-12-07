import { useState } from "react";
import { ApiError, json } from "./api";
import type { Api } from "./api";
import type { Ticket } from "./tickets";
import { priorities } from "./tickets";
import { ErrorNotice, Lookup } from "./ui";

export function NewTicket({
    api,
    close,
    created,
    initialClient = "",
}: {
    api: Api;
    close: () => void;
    created: (id: string) => void;
    initialClient?: string;
}) {
    const [client, setClient] = useState(initialClient),
        [contact, setContact] = useState(""),
        [subject, setSubject] = useState(""),
        [description, setDescription] = useState(""),
        [priority, setPriority] = useState("normal");
    const [error, setError] = useState<unknown>(null),
        [busy, setBusy] = useState(false);
    return (
        <section className="panel new-ticket">
            <button onClick={close}>← Back to tickets</button>
            <h2>New ticket</h2>
            <p>Choose a client and contact, then describe the issue.</p>
            <ErrorNotice error={error} />
            {error instanceof ApiError &&
                Object.entries(error.errors).map(([field, messages]) => (
                    <p className="field-error" key={field}>
                        {field}: {messages.join(" ")}
                    </p>
                ))}
            <form
                onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setError(null);
                    try {
                        const result = await api<{ data: Ticket }>(
                            "/tickets",
                            json({
                                client_id: client,
                                contact_id: contact,
                                subject,
                                description,
                                priority,
                            }),
                        );
                        created(result.data.id);
                    } catch (e) {
                        setError(e);
                    } finally {
                        setBusy(false);
                    }
                }}
            >
                <Lookup
                    api={api}
                    path="/clients?active=1"
                    label="Client"
                    value={client}
                    onChange={(id) => {
                        setClient(id);
                        setContact("");
                    }}
                />
                {client && (
                    <Lookup
                        key={client}
                        api={api}
                        path={`/clients/${client}/contacts?active=1`}
                        label="Contact"
                        value={contact}
                        onChange={setContact}
                    />
                )}
                <label htmlFor="subject">Subject</label>
                <input
                    id="subject"
                    required
                    maxLength={255}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                />
                <label htmlFor="description">Description</label>
                <textarea
                    id="description"
                    required
                    maxLength={50000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                />
                <label htmlFor="priority">Priority</label>
                <select
                    id="priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                >
                    {priorities.map((p) => (
                        <option key={p}>{p}</option>
                    ))}
                </select>
                <div className="form-footer">
                    <small>Starts Open. You can claim it after creation.</small>
                    <button
                        className="primary"
                        disabled={busy || !client || !contact}
                    >
                        {busy ? "Creating…" : "Create ticket"}
                    </button>
                </div>
            </form>
        </section>
    );
}
