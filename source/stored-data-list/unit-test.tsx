// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { StoredDataList } from "@sharadox/account-web-library/stored-data-list";

afterEach(cleanup);

test("three groups, each with its badge's words, every piece listed with its reason where it isn't encrypted", () => {
  render(<StoredDataList locale="en" applicationName="Sharadox" />);
  const group = (name: string) => screen.getByRole("heading", { name }).closest("section")!;
  const endToEnd = group("End-to-End Encrypted");
  expect(endToEnd.textContent).toContain("Sharadox can't read them.");
  expect(within(endToEnd).getByText("Your Private Keys")).toBeTruthy();
  const server = group("Encrypted on Our Servers");
  expect(within(server).getByText("Authenticator Application Secrets")).toBeTruthy();
  const none = group("Not Encrypted");
  expect(within(server).getByText("Name").closest("li")!.textContent).toContain(
    "Our server opens it only to show it to you",
  );
  expect(within(server).getByText("Emails").closest("li")!.textContent).toContain("only to send you an email");
  expect(within(none).queryByText("Name")).toBeNull();
  expect(within(none).getByText("Access Tokens, Codes and Application Secrets").closest("li")!.textContent).toContain(
    "nobody, Sharadox included, can turn it back",
  );
});

test("what is not encrypted yet says so, in the Not Encrypted group", () => {
  render(
    <StoredDataList
      locale="en"
      applicationName="Sharadox"
      fields={[{ key: "note", label: { en: "Notes", pt: "Notas" }, protection: "not-yet" }]}
    />,
  );
  const none = screen.getByRole("heading", { name: "Not Encrypted" }).closest("section")!;
  expect(within(none).getByText("Notes").closest("li")!.textContent).toContain("Not Encrypted Yet");
});

test("in Portuguese, and with an Application's own pieces instead", () => {
  render(
    <StoredDataList
      locale="pt"
      applicationName="Luis Pires Decor"
      fields={[{ key: "note", label: { en: "Notes", pt: "Notas" }, protection: "server" }]}
    />,
  );
  expect(screen.getByRole("heading", { name: "Encriptado nos Nossos Servidores" })).toBeTruthy();
  expect(screen.getByText("Notas")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Encriptado Ponta a Ponta" })).toBeNull();
});
