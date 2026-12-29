import { describe, expect, it } from "vitest";
import { aiAppFor, isKnownReturn } from "./oauth-redirects";

describe("aiAppFor", () => {
  it("knows each app by its return address", () => {
    for (const [address, app] of [
      ["https://claude.ai/api/mcp/auth_callback", "claude"],
      ["https://claude.com/api/mcp/auth_callback", "claude"],
      ["https://chatgpt.com/connector/oauth/ab_C-123", "chatgpt"],
      ["https://chatgpt.com/connector_platform_oauth_redirect", "chatgpt"],
    ]) expect(aiAppFor(address), address).toBe(app);
  });
  it("tells tools on this computer apart by name, and refuses other names", () => {
    expect(aiAppFor("http://127.0.0.1:5000/callback/abc123", "Codex")).toBe("codex");
    expect(aiAppFor("http://localhost:53682/callback", "Claude Code (fitness)")).toBe("claude");
    expect(aiAppFor("http://[::1]:8080/cb", "Claude")).toBe("claude");
    expect(aiAppFor("http://localhost:53682/callback", "Claude Code (codex)")).toBe("claude");
    for (const name of ["Some other tool", "Claudette", "", null, undefined]) expect(aiAppFor("http://127.0.0.1:5000/callback", name), String(name)).toBeNull();
    expect(aiAppFor("https://claude.ai/api/mcp/auth_callback", "Codex")).toBe("claude");
    expect(aiAppFor("https://evil.test/callback", "Codex")).toBeNull();
  });
  it("refuses everything else, including look-alikes", () => {
    for (const bad of [
      "https://evil.test/api/mcp/auth_callback",
      "https://claude.ai.evil.test/api/mcp/auth_callback",
      "https://evil.test/?x=https://claude.ai/api/mcp/auth_callback",
      "https://claude.ai/other/path",
      "https://claude.ai/api/mcp/auth_callback?next=https://evil.test",
      "http://claude.ai/api/mcp/auth_callback",
      "https://user@claude.ai/api/mcp/auth_callback",
      "https://chatgpt.com.evil.test/connector/oauth/abc",
      "https://evil.test/connector/oauth/abc",
      "https://sub.chatgpt.com/connector/oauth/abc",
      "https://chatgpt.com:8443/connector/oauth/abc",
      "https://chatgpt.com/connector/oauth/",
      "https://chatgpt.com/connector/oauth/abc/def",
      "https://chatgpt.com/connector/oauth/../../g/abc",
      "https://chatgpt.com/connector/oauth/abc%2F..%2Fx",
      "https://chatgpt.com/connector/oauth/abc?next=https://evil.test",
      "https://chatgpt.com/connector/oauth/abc#x",
      "https://chatgpt.com/connector_platform_oauth_redirect/x",
      "https://user@chatgpt.com/connector/oauth/abc",
      "http://chatgpt.com/connector/oauth/abc",
      "http://localhost.evil.test/cb",
      "http://127.0.0.1.evil.test/cb",
      "https://localhost/cb",
      "javascript:alert(1)",
      "claude://callback",
      "",
      null,
    ]) expect(aiAppFor(bad), String(bad)).toBeNull();
  });
  it("checks where an already allowed app is sent, with the answer in the address", () => {
    for (const good of [
      "https://claude.ai/api/mcp/auth_callback?code=abc&state=x%2Fy",
      "https://chatgpt.com/connector/oauth/ab_C-123?code=abc&state=x",
      "http://127.0.0.1:5000/callback?code=abc",
    ]) expect(isKnownReturn(good), good).toBe(true);
    for (const bad of [
      "https://evil.test/cb?code=abc",
      "https://evil.test/cb?code=abc&next=https://claude.ai/api/mcp/auth_callback",
      "https://claude.ai/other?code=abc",
      "https://chatgpt.com/g/abc?code=abc",
      "https://claude.ai/api/mcp/auth_callback#code=abc",
      "not an address",
    ]) expect(isKnownReturn(bad), bad).toBe(false);
  });
});
