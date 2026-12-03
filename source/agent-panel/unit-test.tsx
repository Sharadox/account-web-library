// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AgentPanel } from "@sharadox/account-web-library/agent-panel";
import type { AgentPanelProperties } from "@sharadox/account-web-library/agent-panel/type";
import { renderAccountScreen } from "@sharadox/account-web-library/test-screen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
afterEach(cleanup);

const done = async () => ({ status: "done" as const });
const agent = {
  id: "a1",
  name: "Planner",
  identifier: "ana-planner",
  createdAt: "2026-12-01T10:00:00Z",
  keys: [{ id: "k1", name: "Server", createdAt: "2026-12-01T10:00:00Z", lastUsedAt: "2026-12-02T10:00:00Z" }],
};
const setUp = (change: Partial<AgentPanelProperties> = {}) => {
  const properties: AgentPanelProperties = {
    locale: "en",
    agents: [agent],
    create: vi.fn(done),
    remove: vi.fn(done),
    addKey: vi.fn(done),
    revokeKey: vi.fn(done),
    ...change,
  };
  const view = renderAccountScreen(<AgentPanel {...properties} />);
  return { ...properties, ...view };
};
const press = (name: string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));
const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("each agent with its id to copy and its keys", () => {
  setUp();
  expect(screen.getByText("Planner")).toBeTruthy();
  expect(screen.getByText(/@ana-planner/)).toBeTruthy();
  expect(screen.getByText("a1")).toBeTruthy();
  expect(screen.getByText("Server")).toBeTruthy();
});

test("an Add button before the form, then the agent is made", async () => {
  const { create } = setUp({ agents: [] });
  expect(screen.getByText("None yet.")).toBeTruthy();
  await press("Add");
  fill(/Name/, " Robot ");
  fill(/Identifier/, " ana-robot ");
  await press("Create Agent");
  expect(create).toHaveBeenCalledWith({ name: "Robot", identifier: "ana-robot" });
  expect(screen.queryByLabelText(/Identifier/)).toBeNull();
});

test("a refusal is explained and the form stays; Cancel closes it", async () => {
  setUp({ create: async () => ({ status: "refused", reason: "identifier-taken" }) });
  await press("Add");
  await press("Create Agent");
  expect(screen.getByRole("alert").textContent).toContain("taken");
  await press("Cancel");
  expect(screen.queryByLabelText(/Identifier/)).toBeNull();
});

test("a key is added from its public half", async () => {
  const { addKey } = setUp();
  await press("Add Key");
  fill(/Key Name/, "Laptop");
  fill(/Public Key/, '{"kty":"EC"}');
  await press("Save");
  expect(addKey).toHaveBeenCalledWith("a1", { name: "Laptop", publicKey: '{"kty":"EC"}' });
  expect(screen.queryByLabelText(/Public Key/)).toBeNull();
});

test("a wrong key is explained; Cancel closes the form", async () => {
  setUp({ addKey: async () => ({ status: "refused", reason: "key-invalid" }) });
  await press("Add Key");
  await press("Save");
  expect(screen.getByRole("alert").textContent).toContain("P-256");
  await press("Cancel");
  expect(screen.queryByLabelText(/Public Key/)).toBeNull();
});

test("a key is revoked and an agent removed, each with its own loader", async () => {
  let finish = () => {};
  const slow = () => new Promise<{ status: "done" }>((resolve) => (finish = () => resolve({ status: "done" })));
  const { revokeKey, remove } = setUp({ revokeKey: vi.fn(slow), remove: vi.fn(slow) });
  fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
  expect(revokeKey).toHaveBeenCalledWith("a1", "k1");
  expect(screen.getAllByRole("button", { name: "Removing…" })).toHaveLength(1);
  await act(async () => finish());
  fireEvent.click(screen.getByRole("button", { name: "Remove Agent" }));
  expect(remove).toHaveBeenCalledWith("a1");
  expect(screen.getAllByRole("button", { name: "Removing…" })).toHaveLength(1);
  await act(async () => finish());
});

test("a key never used says so, and on its way shows skeletons with nothing to press", () => {
  setUp({ agents: [{ ...agent, keys: [{ ...agent.keys[0]!, lastUsedAt: null }] }] });
  expect(screen.getByText(/Never Used/)).toBeTruthy();
  cleanup();
  const { container } = setUp({ agents: undefined });
  expect(container.querySelector("ul[aria-busy=true]")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add" }).hasAttribute("disabled")).toBe(true);
});
