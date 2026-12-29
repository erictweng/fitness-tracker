import { describe, expect, it } from "vitest";
import { aiAppFor } from "./oauth-redirects";

describe("aiAppFor", () => {
  it("knows each app by its return address", () => {
    for (const [address, app] of [
      ["https://claude.ai/api/mcp/auth_callback", "claude"],
      ["https://claude.com/api/mcp/auth_callback", "claude"],
      ["https://chatgpt.com/connector/oauth/ab_C-123", "chatgpt"],
      ["https://chatgpt.com/connector_platform_oauth_redirect", "chatgpt"],
      ["http://localhost:53682/callback", "claude"],
      ["http://127.0.0.1:3999/callback", "claude"],
      ["http://[::1]:8080/cb", "claude"],
    ]) expect(aiAppFor(address), address).toBe(app);
  });
  it("uses the name only to tell local tools apart", () => {
    expect(aiAppFor("http://127.0.0.1:5000/callback/abc123", "Codex")).toBe("codex");
    expect(aiAppFor("http://127.0.0.1:5000/callback", "Claude Code (fitness)")).toBe("claude");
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
});
