// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationLanguageList } from "@sharadox/account-web-library/application-language-list";

afterEach(cleanup);

test("the languages it speaks by name, English locked; a tag checked as typed; added and deleted at once", async () => {
  const setLanguages = vi.fn(async () => null);
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationLanguageList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        languages={["en", "pt"]}
        setLanguages={setLanguages}
      />
    </ToastProvider>,
  );
  expect(screen.getByRole("heading", { name: "Languages" })).toBeTruthy();
  expect(screen.getByText("English")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete English" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add Language" }));
  const field = screen.getByRole("textbox", { name: "Language" });
  fireEvent.change(field, { target: { value: "Portuguese" } });
  expect(screen.getByRole("alert").textContent).toBe("That isn't a BCP 47 language tag.");
  fireEvent.change(field, { target: { value: "FR" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(setLanguages).toHaveBeenCalledWith({ applicationId: "app", languages: ["en", "pt", "fr"] });
  expect(screen.getByText("French")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete Portuguese" })));
  expect(setLanguages).toHaveBeenLastCalledWith({ applicationId: "app", languages: ["en", "fr"] });
  expect(screen.queryByText("Portuguese")).toBeNull();
});
