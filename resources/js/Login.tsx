import { useState } from "react";
import { ApiError, createApi, json } from "./api";
import type { Session } from "./session";
import type { User } from "./tickets";
import { ErrorNotice } from "./ui";

export function Login({
    message,
    onLogin,
    forgot,
}: {
    message: string;
    onLogin: (session: Session) => void;
    forgot: () => void;
}) {
    const [email, setEmail] = useState(""),
        [password, setPassword] = useState(""),
        [error, setError] = useState<unknown>(null),
        [busy, setBusy] = useState(false);
    return (
        <main className="login">
            <section className="panel">
                <div className="brand">
                    <span className="brand-mark">C</span> CaseLantern
                </div>
                <h1>Sign in</h1>
                <p>Sign in on your organization’s subdomain.</p>
                <p role="status">{message}</p>
                <ErrorNotice error={error} />
                {error instanceof ApiError &&
                    Object.entries(error.errors).map(([key, values]) => (
                        <p className="field-error" key={key}>
                            {key}: {values.join(" ")}
                        </p>
                    ))}
                <form
                    onSubmit={async (e) => {
                        e.preventDefault();
                        setBusy(true);
                        setError(null);
                        try {
                            const result = await createApi("")<{
                                access_token: string;
                                expires_at: string;
                                user: User;
                            }>("/login", json({ email, password }));
                            const capabilities = await createApi(
                                result.access_token,
                            )<{ data: string[] }>("/capabilities");
                            setPassword("");
                            onLogin({
                                token: result.access_token,
                                expiresAt: result.expires_at,
                                user: result.user,
                                capabilities: capabilities.data,
                            });
                        } catch (e) {
                            setError(e);
                        } finally {
                            setBusy(false);
                        }
                    }}
                >
                    <label htmlFor="email">Email</label>
                    <input
                        id="email"
                        type="email"
                        autoComplete="username"
                        required
                        maxLength={254}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                    />
                    <label htmlFor="password">Password</label>
                    <input
                        id="password"
                        type="password"
                        autoComplete="current-password"
                        required
                        maxLength={1024}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    <button className="primary" disabled={busy}>
                        {busy ? "Signing in…" : "Sign in"}
                    </button>
                </form>
                <button disabled={busy} onClick={forgot}>
                    Forgot password? (Administrators)
                </button>
                <small>
                    Need account access? Contact your organization’s
                    administrator.
                </small>
            </section>
        </main>
    );
}
