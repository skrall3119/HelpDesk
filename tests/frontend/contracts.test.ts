import { afterEach, describe, expect, it, vi } from "vitest";
import { createApi, json } from "../../resources/js/api";
import {
    boardStatuses,
    number,
    readQuery,
    ticketQuery,
    transitions,
} from "../../resources/js/tickets";

afterEach(() => vi.unstubAllGlobals());
describe("URL and workflow contracts", () => {
    it("preserves bigint identifiers and removes layout state from API queries", () => {
        const params = readQuery(
            "?area=clients&layout=inbox&ticket_view=deleted&ticket=9223372036854775807&client_id=9223372036854775806&status=all&view=my&q=VPN",
        );
        expect(params.get("ticket")).toBe("9223372036854775807");
        const api = new URLSearchParams(ticketQuery(params));
        expect(api.has("ticket")).toBe(false);
        expect(api.has("layout")).toBe(false);
        expect(api.has("area")).toBe(false);
        expect(api.has("ticket_view")).toBe(false);
        expect(api.get("client_id")).toBe("9223372036854775806");
        expect(api.get("view")).toBe("my");
    });
    it("discards invalid URL values and unknown parameters", () => {
        expect(
            readQuery(
                "?layout=bad&status=bad&page=-1&token=secret&ticket=1e9",
            ).toString(),
        ).toBe("");
    });
    it("hides paused and closed work until explicitly requested", () => {
        expect(boardStatuses(null)).toEqual([
            "open",
            "in_progress",
            "waiting_on_client",
        ]);
        expect(boardStatuses("on_hold")).toEqual(["on_hold"]);
        expect(boardStatuses("all")).toHaveLength(5);
        expect(transitions.closed).toEqual(["in_progress"]);
        expect(Object.values(transitions).flat()).not.toContain("open");
    });
    it("formats ticket numbers without coercing bigints to numbers", () => {
        expect(number({ ticket_number: "9223372036854775807" } as never)).toBe(
            "CL-9223372036854775807",
        );
    });
});
describe("shared API client", () => {
    it("rejects a cancelled response even if its body finishes loading", async () => {
        const controller = new AbortController();
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({
                status: 200,
                ok: true,
                json: async () => {
                    controller.abort();
                    return { data: [] };
                },
            }),
        );
        await expect(
            createApi("token")("/tickets/1/comments", {
                signal: controller.signal,
            }),
        ).rejects.toMatchObject({ name: "AbortError" });
    });
    it("never returns an empty success for interrupted or malformed JSON", async () => {
        const abort = new DOMException("Cancelled", "AbortError");
        const fetcher = vi
            .fn()
            .mockResolvedValueOnce({
                status: 200,
                ok: true,
                json: async () => {
                    throw abort;
                },
            })
            .mockResolvedValueOnce(new Response("{"))
            .mockResolvedValueOnce(
                new Response("Unavailable", { status: 503 }),
            );
        vi.stubGlobal("fetch", fetcher);
        const api = createApi("token");
        await expect(api("/tickets/1/comments")).rejects.toBe(abort);
        await expect(api("/tickets/1/activity")).rejects.toThrow(/incomplete/);
        await expect(api("/tickets")).rejects.toMatchObject({ status: 503 });
        expect(fetcher).toHaveBeenCalledTimes(3);
    });
    it("sends bearer headers and JSON, never cookies", async () => {
        const fetcher = vi
            .fn()
            .mockResolvedValue(new Response(null, { status: 204 }));
        vi.stubGlobal("fetch", fetcher);
        await createApi("opaque")("/tickets/1/claim", json({}));
        expect(fetcher).toHaveBeenCalledWith(
            "/api/v1/tickets/1/claim",
            expect.objectContaining({
                credentials: "omit",
                method: "POST",
                body: "{}",
                headers: expect.objectContaining({
                    Authorization: "Bearer opaque",
                    Accept: "application/json",
                }),
            }),
        );
    });
    it("expires authentication only for authenticated 401 responses", async () => {
        vi.stubGlobal(
            "fetch",
            vi
                .fn()
                .mockImplementation(() =>
                    Promise.resolve(new Response("{}", { status: 401 })),
                ),
        );
        const expire = vi.fn();
        await expect(createApi("token", expire)("/me")).rejects.toMatchObject({
            status: 401,
        });
        expect(expire).toHaveBeenCalledOnce();
        await expect(createApi("", expire)("/login")).rejects.toMatchObject({
            status: 401,
        });
        expect(expire).toHaveBeenCalledOnce();
    });
    it("does not retry conflicting mutations and retains validation fields", async () => {
        const fetcher = vi.fn().mockResolvedValue(
            new Response('{"errors":{"reason":["Required"]}}', {
                status: 409,
            }),
        );
        vi.stubGlobal("fetch", fetcher);
        await expect(
            createApi("token")("/tickets/1/status", json({})),
        ).rejects.toMatchObject({
            status: 409,
            errors: { reason: ["Required"] },
        });
        expect(fetcher).toHaveBeenCalledOnce();
    });
});
