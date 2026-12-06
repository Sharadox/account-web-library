import { expect, test } from "vitest";
import { openTicket, sealTicket } from "@sharadox/account-web-library/sealed-ticket";

const secret = "a-root-secret-of-at-least-thirty-two-characters";

test("carries data between steps, unreadable and unchangeable, for one purpose, until it expires", () => {
  const ticket = sealTicket({ accountId: "x" }, { secret, purpose: "authentication", lifetimeSeconds: 60, now: 0 });
  expect(ticket).not.toContain("accountId");
  expect(Buffer.from(ticket.split(".")[2] ?? "", "base64url").toString()).not.toContain("accountId");
  expect(openTicket(ticket, { secret, purpose: "authentication", now: 59_999 })).toEqual({
    valid: true,
    data: { accountId: "x" },
  });
  expect(openTicket(ticket, { secret, purpose: "authentication", now: 60_000 })).toEqual({
    valid: false,
    reason: "expired",
  });
  expect(openTicket(ticket, { secret, purpose: "other", now: 0 })).toEqual({ valid: false, reason: "invalid" });
  const [version, iv, body = ""] = ticket.split(".");
  const changed = `${version}.${iv}.${body.slice(0, 5)}${body[5] === "A" ? "B" : "A"}${body.slice(6)}`;
  expect(openTicket(changed, { secret, purpose: "authentication", now: 0 })).toEqual({
    valid: false,
    reason: "invalid",
  });
  expect(openTicket("nonsense", { secret, purpose: "authentication" })).toEqual({ valid: false, reason: "invalid" });
  const fresh = sealTicket(1, { secret, purpose: "p", lifetimeSeconds: 60 });
  expect(openTicket(fresh, { secret, purpose: "p" })).toEqual({ valid: true, data: 1 });
});
