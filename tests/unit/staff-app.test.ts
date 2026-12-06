import { afterEach, describe, expect, it } from "vitest";
import { publicOrigin, redirectAllowed } from "@/modules/ai/oauth";
import { formatCode, normaliseCode, pairingLink } from "@/modules/mobile/pairing";
import { bearer } from "@/lib/auth/app-token";

describe("AI assistant redirect URIs", () => {
  afterEach(() => {
    delete process.env.AI_ASSISTANT_REDIRECT_ORIGINS;
  });
  it("allows Claude, ChatGPT and local apps", () => {
    expect(redirectAllowed("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectAllowed("https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true);
    expect(redirectAllowed("http://localhost:6274/oauth/callback")).toBe(true);
    expect(redirectAllowed("http://127.0.0.1:33418/callback")).toBe(true);
  });
  it("refuses other sites, plain http, look-alikes, fragments and junk", () => {
    expect(redirectAllowed("https://evil.example/callback")).toBe(false);
    expect(redirectAllowed("http://claude.ai/callback")).toBe(false);
    expect(redirectAllowed("https://claude.ai.evil.example/callback")).toBe(false);
    expect(redirectAllowed("http://evil.example/localhost")).toBe(false);
    expect(redirectAllowed("https://claude.ai/callback#x")).toBe(false);
    expect(redirectAllowed("not a url")).toBe(false);
  });
  it("adds origins from AI_ASSISTANT_REDIRECT_ORIGINS", () => {
    process.env.AI_ASSISTANT_REDIRECT_ORIGINS = "https://other.app/, https://x.example";
    expect(redirectAllowed("https://other.app/cb")).toBe(true);
    expect(redirectAllowed("https://x.example/cb")).toBe(true);
  });
});

describe("public origin", () => {
  it("prefers the proxy's forwarded host and protocol", () => {
    expect(publicOrigin(new Headers({ host: "internal:3000", "x-forwarded-host": "academy.example, proxy", "x-forwarded-proto": "https" }))).toBe("https://academy.example");
  });
  it("uses http only for localhost", () => {
    expect(publicOrigin(new Headers({ host: "localhost:3000" }))).toBe("http://localhost:3000");
    expect(publicOrigin(new Headers({ host: "academy.example" }))).toBe("https://academy.example");
  });
});

describe("staff app pairing and bearer token", () => {
  it("ignores case, spaces and dashes in the pairing code", () => {
    expect(normaliseCode(" k7qm-2xpa ")).toBe("K7QM2XPA");
    expect(formatCode("K7QM2XPA")).toBe("K7QM-2XPA");
  });
  it("puts the code and the site in the QR deep link", () => {
    expect(pairingLink("K7QM-2XPA", "https://academy.example")).toBe("beautydesk://pair?code=K7QM2XPA&host=https%3A%2F%2Facademy.example");
    process.env.ACADEMY_APP_SCHEME = "glowacademy";
    expect(pairingLink("K7QM-2XPA", "http://localhost:3000")).toBe("glowacademy://pair?code=K7QM2XPA&host=http%3A%2F%2Flocalhost%3A3000");
    delete process.env.ACADEMY_APP_SCHEME;
  });
  it("reads only a well-formed bearer token", () => {
    const token = "a".repeat(43);
    expect(bearer(new Request("http://x", { headers: { authorization: `Bearer ${token}` } }))).toBe(token);
    expect(bearer(new Request("http://x", { headers: { authorization: `bearer ${token}` } }))).toBe(token);
    expect(bearer(new Request("http://x", { headers: { authorization: "Bearer short" } }))).toBeNull();
    expect(bearer(new Request("http://x", { headers: { authorization: `Basic ${token}` } }))).toBeNull();
    expect(bearer(new Request("http://x"))).toBeNull();
  });
});
