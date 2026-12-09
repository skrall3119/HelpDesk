import { useState } from "react";
import { createApi, json } from "./api";
import { Validation } from "./management";

export type RecoveryLink = { token: string; email: string };
export function readRecoveryLink(): RecoveryLink | null {
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (!params.has("reset-password")) return null;
    return {
        token: params.get("reset-password") || "",
        email: params.get("email") || "",
    };
}

export function PasswordRecovery({
    link,
    close,
    completed,
}: {
    link: RecoveryLink | null;
    close: () => void;
    completed: (message: string) => void;
}) {
    const [email, setEmail] = useState(link?.email || ""),
        [password, setPassword] = useState(""),
        [confirmation, setConfirmation] = useState("");
    const [error, setError] = useState<unknown>(null),
        [busy, setBusy] = useState(false),
        [notice, setNotice] = useState("");
    const invalidLink =
        link &&
        (!/^[a-f0-9]{64}$/.test(link.token) ||
            !link.email ||
            link.email.length > 254);
    return (
        <main className="login">
            <section className="panel">
                <div className="brand">
                    <span className="brand-mark">C</span>CaseLantern
                </div>
                <h1>
                    {link
                        ? "Reset administrator password"
                        : "Forgot administrator password"}
                </h1>
                <p>
                    {link
                        ? "Enter a new password. Existing logins will be signed out."
                        : "Administrator accounts only. Other employees should contact their administrator."}
                </p>
                <Validation error={error} />
                <p role="status">{notice}</p>
                {invalidLink ? (
                    <p role="alert">
                        This reset link is incomplete or invalid. Request a new
                        link from the sign-in page.
                    </p>
                ) : (
                    <form
                        onSubmit={async (e) => {
                            e.preventDefault();
                            if (busy) return;
                            setError(null);
                            setNotice("");
                            if (link && password !== confirmation) {
                                setError(new Error("Passwords must match."));
                                return;
                            }
                            if (
                                link &&
                                new TextEncoder().encode(password).length > 72
                            ) {
                                setError(
                                    new Error(
                                        "Password must not exceed 72 UTF-8 bytes.",
                                    ),
                                );
                                return;
                            }
                            setBusy(true);
                            try {
                                const result = await createApi("")<{
                                    message: string;
                                }>(
                                    link
                                        ? "/password/reset"
                                        : "/password/forgot",
                                    json(
                                        link
                                            ? {
                                                  email: link.email,
                                                  token: link.token,
                                                  password,
                                                  password_confirmation:
                                                      confirmation,
                                              }
                                            : { email: email.trim() },
                                    ),
                                );
                                setPassword("");
                                setConfirmation("");
                                if (link) completed(result.message);
                                else setNotice(result.message);
                            } catch (e) {
                                setError(e);
                            } finally {
                                setBusy(false);
                            }
                        }}
                    >
                        {link ? (
                            <>
                                <p>{link.email}</p>
                                <label htmlFor="new-password">
                                    New password
                                </label>
                                <input
                                    id="new-password"
                                    type="password"
                                    autoComplete="new-password"
                                    required
                                    minLength={8}
                                    value={password}
                                    onChange={(e) =>
                                        setPassword(e.target.value)
                                    }
                                />
                                <label htmlFor="confirm-password">
                                    Confirm new password
                                </label>
                                <input
                                    id="confirm-password"
                                    type="password"
                                    autoComplete="new-password"
                                    required
                                    minLength={8}
                                    value={confirmation}
                                    onChange={(e) =>
                                        setConfirmation(e.target.value)
                                    }
                                />
                                <p className="muted">
                                    At least 8 characters; maximum 72 UTF-8
                                    bytes.
                                </p>
                            </>
                        ) : (
                            <>
                                <label htmlFor="recovery-email">
                                    Administrator email
                                </label>
                                <input
                                    id="recovery-email"
                                    type="email"
                                    autoComplete="username"
                                    maxLength={254}
                                    required
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            </>
                        )}
                        <button className="primary" disabled={busy}>
                            {busy
                                ? "Submitting…"
                                : link
                                  ? "Reset password"
                                  : "Send reset link"}
                        </button>
                    </form>
                )}
                <button disabled={busy} onClick={close}>
                    Back to sign in
                </button>
            </section>
        </main>
    );
}
