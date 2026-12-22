export class ApiError extends Error {
    constructor(
        public status: number,
        message: string,
        public errors: Record<string, string[]> = {},
    ) {
        super(message);
    }
}

// Tokens are sent only in Authorization headers, never URLs or logs.
export function createApi(
    token: string,
    expired: () => void = () => {},
    tenantId = "",
    userId = "",
) {
    return async function api<T>(
        path: string,
        init: RequestInit = {},
    ): Promise<T> {
        const response = await fetch(`/api/v1${path}`, {
            ...init,
            credentials: "omit",
            headers: {
                Accept: "application/json",
                ...(init.body ? { "Content-Type": "application/json" } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(tenantId ? { "X-CaseLantern-Tenant": tenantId } : {}),
                ...(userId ? { "X-CaseLantern-User": userId } : {}),
                ...init.headers,
            },
        });
        if (response.status === 204) return undefined as T;
        const data = await response.json().catch((error) => {
            // Switching views can cancel a read after the headers arrive.
            if (error?.name === "AbortError") throw error;
            if (response.ok) {
                throw new ApiError(
                    response.status,
                    "The server response was incomplete. Refresh to check the current record.",
                );
            }
            return {};
        });
        init.signal?.throwIfAborted();
        if (!response.ok) {
            if (response.status === 401 && token) expired();
            const message =
                response.status === 409
                    ? (data.message ||
                          "This record changed or the action conflicts with its current state.") +
                      " Reload and review the current record before trying again."
                    : response.status === 429
                      ? `Too many requests. Wait ${response.headers.get("Retry-After") || "a few"} seconds before trying again.`
                      : data.message ||
                        `Request failed (${response.status}). Please try again.`;
            throw new ApiError(response.status, message, data.errors);
        }
        return data as T;
    };
}
export type Api = ReturnType<typeof createApi>;
export const json = (body: unknown, method = "POST"): RequestInit => ({
    method,
    body: JSON.stringify(body),
});
export const errorText = (error: unknown) =>
    error instanceof Error
        ? error.message
        : "Unable to connect. Please try again.";
