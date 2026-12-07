// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationLanguageList } from "@sharadox/account-web-library/application-language-list";

afterEach(cleanup);

test("the languages it speaks by name, English locked; English or Portuguese checked as typed; added and deleted at once", async () => {
  const setLanguages = vi.fn(async () => null);
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationLanguageList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        languages={["en"]}
        setLanguages={setLanguages}
      />
    </ToastProvider>,
  );
  expect(screen.getByRole("heading", { name: "Languages" })).toBeTruthy();
  expect(screen.getByText("English")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete English" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add Language" }));
  const field = screen.getByRole("textbox", { name: "Language" });
  for (const value of ["Portuguese", "FR"]) {
    fireEvent.change(field, { target: { value } });
    expect(screen.getByRole("alert").textContent).toBe("Only English (en) and Portuguese (pt), for now.");
  }
  fireEvent.change(field, { target: { value: "PT-pt" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(setLanguages).toHaveBeenCalledWith({ applicationId: "app", languages: ["en", "pt"] });
  expect(screen.getByText("Portuguese")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete Portuguese" })));
  expect(setLanguages).toHaveBeenLastCalledWith({ applicationId: "app", languages: ["en"] });
  expect(screen.queryByText("Portuguese")).toBeNull();
});
