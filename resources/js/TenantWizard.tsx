import { useEffect, useRef, useState } from "react";
import { ApiError, json } from "./api";
import type { Api } from "./api";
import { ErrorNotice } from "./ui";

const empty = {
    name: "",
    slug: "",
    admin_name: "",
    admin_email: "",
    password: "",
    password_confirmation: "",
};
const steps = ["Organization", "Administrator", "Review", "Complete"];
type Created = { name: string; slug: string; login_url: string };

export function TenantWizard({ api }: { api: Api }) {
    const [draft, setDraft] = useState(empty),
        [step, setStep] = useState(0);
    const [domain, setDomain] = useState(""),
        [error, setError] = useState<unknown>(null);
    const [fields, setFields] = useState<Record<string, string[]>>({});
    const [busy, setBusy] = useState(false),
        [created, setCreated] = useState<Created | null>(null);
    const [attempt, setAttempt] = useState(0);
    const submitting = useRef(false),
        heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        const controller = new AbortController();
        setError(null);
        api<{ data: { base_domain: string } }>("/platform/tenant-setup", {
            signal: controller.signal,
        })
            .then((r) => {
                if (!controller.signal.aborted) setDomain(r.data.base_domain);
            })
            .catch((e) => {
                if (!controller.signal.aborted) setError(e);
            });
        return () => controller.abort();
    }, [api, attempt]);
    useEffect(() => {
        heading.current?.focus();
    }, [step, created]);
    useEffect(() => {
        const leave = (event: BeforeUnloadEvent) => {
            if (!created && Object.values(draft).some(Boolean))
                event.preventDefault();
        };
        window.addEventListener("beforeunload", leave);
        return () => window.removeEventListener("beforeunload", leave);
    }, [draft, created]);
    function change(key: keyof typeof empty, value: string) {
        setDraft((d) => ({ ...d, [key]: value }));
        setFields((f) => ({ ...f, [key]: [] }));
    }
    function field(
        key: keyof typeof empty,
        label: string,
        options: {
            type?: string;
            minLength?: number;
            maxLength?: number;
            pattern?: string;
            help?: string;
        } = {},
    ) {
        return (
            <label>
                <span id={`${key}-label`}>{label}</span>
                <input
                    name={key}
                    value={draft[key]}
                    required
                    type={options.type || "text"}
                    minLength={options.minLength}
                    maxLength={options.maxLength}
                    pattern={options.pattern}
                    autoComplete={
                        options.type === "password" ? "new-password" : "off"
                    }
                    aria-invalid={Boolean(fields[key]?.length)}
                    aria-labelledby={`${key}-label`}
                    aria-describedby={`${key}-help`}
                    onChange={(e) => change(key, e.target.value)}
                />
                <span
                    id={`${key}-help`}
                    className={fields[key]?.length ? "danger" : "muted"}
                >
                    {fields[key]?.join(" ") || options.help}
                </span>
            </label>
        );
    }
    async function next(event: React.FormEvent) {
        event.preventDefault();
        if (submitting.current) return;
        setError(null);
        setFields({});
        if (step === 0) {
            if (!draft.name.trim()) {
                setFields({ name: ["Enter an organization name."] });
                return;
            }
            if (
                [
                    "www",
                    "api",
                    "admin",
                    "platform",
                    "mail",
                    "localhost",
                ].includes(draft.slug)
            ) {
                setFields({
                    slug: ["This subdomain is reserved. Choose another."],
                });
                return;
            }
        }
        if (step === 1) {
            const invalid: Record<string, string[]> = {};
            if (!draft.admin_name.trim())
                invalid.admin_name = ["Enter an administrator name."];
            if (new TextEncoder().encode(draft.password).length > 72)
                invalid.password = ["Password must not exceed 72 UTF-8 bytes."];
            if (draft.password !== draft.password_confirmation)
                invalid.password_confirmation = ["Passwords must match."];
            if (Object.keys(invalid).length) {
                setFields(invalid);
                return;
            }
        }
        if (step < 2) {
            setStep((s) => s + 1);
            return;
        }
        submitting.current = true;
        setBusy(true);
        try {
            const response = await api<{ data: Created }>(
                "/platform/tenants",
                json(draft),
            );
            setDraft(empty);
            setCreated(response.data);
            setStep(3);
        } catch (e) {
            setError(e);
            if (e instanceof ApiError && e.status === 422) {
                setFields(e.errors);
                setStep(e.errors.name || e.errors.slug ? 0 : 1);
            }
        } finally {
            submitting.current = false;
            setBusy(false);
        }
    }
    return (
        <section className="tenant-wizard">
            <p className="muted">Platform administration</p>
            <h1>New tenant</h1>
            <ol className="wizard-steps" aria-label="Tenant setup progress">
                {steps.map((label, i) => (
                    <li
                        key={label}
                        aria-current={step === i ? "step" : undefined}
                    >
                        <span aria-hidden="true">{i < step ? "✓" : i + 1}</span>
                        {label}
                    </li>
                ))}
            </ol>
            <div className="panel management-card">
                <h2 ref={heading} tabIndex={-1}>
                    {created ? "Tenant created" : steps[step]}
                </h2>
                <ErrorNotice error={error} />
                {!domain ? (
                    error ? (
                        <button onClick={() => setAttempt((n) => n + 1)}>
                            Retry setup check
                        </button>
                    ) : (
                        <p role="status">Loading setup…</p>
                    )
                ) : created ? (
                    <>
                        <p role="status">
                            {created.name} and its first administrator are
                            ready.
                        </p>
                        <p>
                            <a
                                href={created.login_url}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {created.login_url}
                            </a>
                        </p>
                        <p>
                            Give the administrator this link and the password
                            you entered through your usual secure channel. No
                            setup email is sent.
                        </p>
                        <button
                            onClick={() => {
                                setCreated(null);
                                setStep(0);
                                setError(null);
                            }}
                        >
                            Create another tenant
                        </button>
                    </>
                ) : (
                    <form onSubmit={next}>
                        <fieldset disabled={busy} className="wizard-fields">
                            <legend className="sr-only">
                                {steps[step]} details
                            </legend>
                            {step === 0 && (
                                <>
                                    {field("name", "Organization name", {
                                        maxLength: 255,
                                    })}
                                    {field("slug", "Subdomain", {
                                        maxLength: 63,
                                        pattern: "[a-z0-9]+(-[a-z0-9]+)*",
                                        help: "Lowercase letters, numbers, and single hyphens between words. Availability is checked when you create the tenant.",
                                    })}
                                    <p className="wizard-url">
                                        Login URL: https://
                                        {draft.slug || "your-organization"}.
                                        {domain}/
                                    </p>
                                </>
                            )}
                            {step === 1 && (
                                <>
                                    {field("admin_name", "Administrator name", {
                                        maxLength: 255,
                                    })}
                                    {field(
                                        "admin_email",
                                        "Administrator email",
                                        { type: "email", maxLength: 254 },
                                    )}
                                    {field("password", "Initial password", {
                                        type: "password",
                                        minLength: 12,
                                        help: "At least 12 characters, at most 72 UTF-8 bytes. This password is not saved in your browser storage.",
                                    })}
                                    {field(
                                        "password_confirmation",
                                        "Confirm password",
                                        { type: "password", minLength: 12 },
                                    )}
                                </>
                            )}
                            {step === 2 && (
                                <>
                                    <dl className="wizard-review">
                                        <dt>Organization</dt>
                                        <dd>{draft.name.trim()}</dd>
                                        <dt>Login URL</dt>
                                        <dd>
                                            https://{draft.slug}.{domain}/
                                        </dd>
                                        <dt>Administrator</dt>
                                        <dd>
                                            {draft.admin_name.trim()} ·{" "}
                                            {draft.admin_email
                                                .trim()
                                                .toLowerCase()}
                                        </dd>
                                        <dt>Initial password</dt>
                                        <dd>Entered — hidden for security</dd>
                                    </dl>
                                    <p>
                                        The administrator can manage this
                                        organization. Platform-owner access is
                                        not included.
                                    </p>
                                    <p>
                                        If the request times out, check the
                                        login URL before submitting again. An
                                        existing subdomain will never be
                                        overwritten.
                                    </p>
                                </>
                            )}
                            <div className="management-actions">
                                {step > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setStep((s) => s - 1);
                                            setError(null);
                                        }}
                                    >
                                        Back
                                    </button>
                                )}
                                <button className="primary" type="submit">
                                    {busy
                                        ? "Creating tenant…"
                                        : step === 2
                                          ? "Create tenant"
                                          : "Continue"}
                                </button>
                            </div>
                        </fieldset>
                    </form>
                )}
            </div>
        </section>
    );
}
