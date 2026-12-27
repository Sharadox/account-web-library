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
  expect(within(none).getByText("Name").closest("li")!.textContent).toContain("Not Encrypted Yet");
  expect(within(none).getByText("Access Tokens, Codes and Application Secrets").closest("li")!.textContent).toContain(
    "Only a fingerprint is kept.",
  );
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
