import { useState } from "react";
import type { Api } from "./api";
import {
    RecordForm,
    RecordAction,
    nameField,
    emailField,
    phoneField,
} from "./management";
import type { ActionSpec, Field, RecordData } from "./management";

const contactFields: Field[] = [
    nameField,
    emailField,
    phoneField,
    { key: "job_title", label: "Job title", max: 255 },
];
const clientFields: Field[] = [
    nameField,
    {
        key: "client_type",
        label: "Client type",
        required: true,
        options: [
            ["business", "Business"],
            ["individual", "Individual"],
        ],
    },
    { ...emailField, label: "General email" },
    { ...phoneField, label: "General phone" },
    ...[
        ["address_line_1", "Address line 1"],
        ["address_line_2", "Address line 2"],
        ["city", "City"],
        ["state", "State / region"],
        ["postal_code", "Postal code"],
        ["country", "Country code"],
    ].map(([key, label]) => ({
        key,
        label,
        max: key === "country" ? 2 : key === "postal_code" ? 32 : 255,
    })),
];

export function ClientActions({
    api,
    client,
    writable,
    lifecycle,
    changed,
}: {
    api: Api;
    client: { id: string; active?: boolean };
    writable: boolean;
    lifecycle: boolean;
    changed: () => void;
}) {
    const [form, setForm] = useState<"client" | "contact" | null>(null),
        [action, setAction] = useState<ActionSpec | null>(null);
    const path = `/clients/${client.id}`;
    return (
        <>
            <div className="management-actions">
                {writable && (
                    <>
                        <button onClick={() => setForm("client")}>
                            Edit client
                        </button>
                        <button onClick={() => setForm("contact")}>
                            Add contact
                        </button>
                    </>
                )}
                {lifecycle && (
                    <button
                        onClick={() =>
                            setAction({
                                path: `${path}/${client.active ? "deactivate" : "restore"}`,
                                readPath: path,
                                title: client.active
                                    ? "Deactivate client"
                                    : "Reactivate client",
                                description: client.active
                                    ? "New tickets will no longer offer this client. Existing tickets and contacts are preserved."
                                    : "Make this client available for new tickets. An active primary contact is required.",
                            })
                        }
                    >
                        {client.active
                            ? "Deactivate client"
                            : "Reactivate client"}
                    </button>
                )}
            </div>
            {form && (
                <RecordForm
                    api={api}
                    title={form === "client" ? "Edit client" : "Add contact"}
                    path={form === "client" ? path : `${path}/contacts`}
                    readPath={form === "client" ? path : undefined}
                    fields={form === "client" ? clientFields : contactFields}
                    help={
                        form === "contact"
                            ? "Enter a name and at least one email address or phone number."
                            : "Country uses a two-letter ISO country code, for example US."
                    }
                    close={() => setForm(null)}
                    saved={() => {
                        setForm(null);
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
                        setAction(null);
                        changed();
                    }}
                />
            )}
        </>
    );
}
export function ContactActions({
    api,
    clientId,
    contact,
    writable,
    lifecycle,
    changed,
}: {
    api: Api;
    clientId: string;
    contact: { id: string; active?: boolean; is_primary: boolean };
    writable: boolean;
    lifecycle: boolean;
    changed: () => void;
}) {
    const [editing, setEditing] = useState(false),
        [action, setAction] = useState<ActionSpec | null>(null);
    const parent = `/clients/${clientId}`,
        path = `${parent}/contacts/${contact.id}`;
    const done = (_?: RecordData) => {
        setEditing(false);
        setAction(null);
        changed();
    };
    return (
        <>
            <div className="management-actions">
                {writable && (
                    <>
                        <button onClick={() => setEditing(true)}>
                            Edit contact
                        </button>
                        {contact.active && !contact.is_primary && (
                            <button
                                onClick={() =>
                                    setAction({
                                        path: `${path}/primary`,
                                        readPath: path,
                                        parentPath: parent,
                                        title: "Make primary contact",
                                        description:
                                            "Replace the client's current primary contact with this contact.",
                                    })
                                }
                            >
                                Make primary contact
                            </button>
                        )}
                    </>
                )}
                {lifecycle && (
                    <button
                        disabled={contact.active && contact.is_primary}
                        title={
                            contact.active && contact.is_primary
                                ? "Choose a replacement primary contact first."
                                : undefined
                        }
                        onClick={() =>
                            setAction({
                                path: `${path}/${contact.active ? "deactivate" : "restore"}`,
                                readPath: path,
                                title: contact.active
                                    ? "Deactivate contact"
                                    : "Reactivate contact",
                                description: contact.active
                                    ? "This contact will be unavailable for new tickets. Existing ticket references are preserved."
                                    : "Make this contact available for ticket selection again.",
                            })
                        }
                    >
                        {contact.active
                            ? "Deactivate contact"
                            : "Reactivate contact"}
                    </button>
                )}
            </div>
            {lifecycle && contact.active && contact.is_primary && (
                <small>
                    Choose a replacement primary contact before deactivating
                    this contact.
                </small>
            )}
            {editing && (
                <RecordForm
                    api={api}
                    path={path}
                    readPath={path}
                    title="Edit contact"
                    fields={contactFields}
                    help="A name and at least one email address or phone number are required."
                    close={() => setEditing(false)}
                    saved={done}
                />
            )}
            {action && (
                <RecordAction
                    api={api}
                    action={action}
                    close={() => setAction(null)}
                    saved={done}
                />
            )}
        </>
    );
}
