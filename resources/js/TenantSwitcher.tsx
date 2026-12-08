import { useEffect, useState } from "react";
import type { Api } from "./api";
import { ErrorNotice } from "./ui";
import { Modal } from "./management";
import { RemoteSelect as Picker } from "./SearchableSelect";
import type { ChoicePage as Result } from "./SearchableSelect";

export function TenantSwitcher({
    api,
    busy,
    change,
    tenant,
    user,
    userName,
}: {
    api: Api;
    busy: boolean;
    change: (tenant: string, user: string) => Promise<void>;
    tenant: string;
    user: string;
    userName: string;
}) {
    const [open, setOpen] = useState(false),
        [draftTenant, setTenant] = useState(tenant),
        [draftUser, setUser] = useState(user);
    const [currentTenantName, setCurrentTenantName] = useState("");
    const [home, setHome] = useState(""),
        [error, setError] = useState<unknown>(null),
        [retry, setRetry] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        api<Result>("/platform/tenants?per_page=1", {
            signal: controller.signal,
            headers: tenant ? { "X-CaseLantern-Tenant": tenant } : {},
        })
            .then((r) => {
                if (!controller.signal.aborted) {
                    setHome(r.home_tenant_id || "");
                    setCurrentTenantName(r.selected?.name || "");
                }
            })
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            });
        return () => controller.abort();
    }, [api, tenant, open, retry]);
    return (
        <>
            <button
                data-view-switch
                onClick={() => {
                    setTenant(tenant);
                    setUser(user);
                    setError(null);
                    setOpen(true);
                }}
            >
                Change view
            </button>
            {open && (
                <Modal
                    title="Change view"
                    close={() => {
                        if (!busy) setOpen(false);
                    }}
                >
                    <form
                        onSubmit={async (e) => {
                            e.preventDefault();
                            setError(null);
                            const outsideForm = [
                                ...document.querySelectorAll("form"),
                            ].some((f) => f !== e.currentTarget);
                            if (
                                outsideForm &&
                                !window.confirm(
                                    "Change view? Unsaved workspace edits will be discarded.",
                                )
                            )
                                return;
                            try {
                                await change(draftTenant || home, draftUser);
                                setOpen(false);
                            } catch (e) {
                                setError(e);
                            }
                        }}
                    >
                        <Picker
                            api={api}
                            path="/platform/tenants"
                            label="Tenant"
                            empty="Home tenant"
                            selectedName={
                                draftTenant === tenant
                                    ? currentTenantName
                                    : undefined
                            }
                            value={draftTenant}
                            disabled={busy}
                            change={(id) => {
                                setTenant(id);
                                setUser("");
                            }}
                        />
                        {home && (
                            <Picker
                                key={draftTenant || home}
                                api={api}
                                path={`/platform/users?tenant_id=${draftTenant || home}`}
                                label="User"
                                value={draftUser}
                                selectedName={
                                    draftUser === user ? userName : undefined
                                }
                                empty="My owner view"
                                disabled={busy}
                                change={setUser}
                            />
                        )}
                        <p>
                            Select My owner view to use your full platform
                            access.
                        </p>
                        <ErrorNotice error={error} />
                        {!home && Boolean(error) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setError(null);
                                    setRetry((n) => n + 1);
                                }}
                            >
                                Retry view options
                            </button>
                        )}
                        <div className="form-actions">
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setOpen(false)}
                            >
                                Cancel
                            </button>
                            <button
                                className="primary"
                                disabled={busy || !home}
                            >
                                {busy ? "Changing view…" : "Apply view"}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}
        </>
    );
}
