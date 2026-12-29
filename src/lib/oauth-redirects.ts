/**
 * Which connected apps the consent page will approve, by where they send the user back.
 * Dynamic client registration lets anyone register an app named "Claude"; only the return
 * address can't be faked, so that's what we check (on the page AND in the approve action).
 *   - Claude (web, desktop, phone): https://claude.ai or https://claude.com /api/mcp/auth_callback
 *   - ChatGPT and its dots: https://chatgpt.com/connector/oauth/<id>, a different id for each connection
 *   - Claude Code, Codex and other local tools: http loopback on the user's own computer (any port)
 */
export type AiApp = "claude" | "chatgpt" | "codex";
export const AI_APP_NAME: Record<AiApp, string> = { claude: "Claude", chatgpt: "ChatGPT", codex: "Codex" };

const CLAUDE_CALLBACKS = new Set(["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"]);
// The second one is what ChatGPT uses if our sign-in server starts naming itself in its replies.
const CHATGPT_CALLBACK = /^https:\/\/chatgpt\.com\/(connector\/oauth\/[A-Za-z0-9_-]{1,128}|connector_platform_oauth_redirect)$/;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The app behind a return address, or null if it isn't allowed. `name` only tells local tools apart, for the label. */
export function aiAppFor(raw: string | null | undefined, name?: string | null): AiApp | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.username || u.password || u.hash) return null;
  if (u.protocol === "https:" && !u.search) {
    const address = `${u.origin}${u.pathname}`;
    if (CLAUDE_CALLBACKS.has(address)) return "claude";
    if (CHATGPT_CALLBACK.test(address)) return "chatgpt";
  }
  if (u.protocol === "http:" && LOOPBACK.has(u.hostname)) return /^codex\b/i.test(name ?? "") ? "codex" : "claude";
  return null;
}
