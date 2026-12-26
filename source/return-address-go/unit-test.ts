import { expect, test, vi } from "vitest";
import { goToReturnAddress } from "@sharadox/account-web-library/return-address-go";

const ACCOUNT = "https://development.account.example.com/en/authentication?return=x";
const setUp = () => ({
  router: { replace: vi.fn(), refresh: vi.fn() },
  place: { href: ACCOUNT, replace: vi.fn() },
});

test("a return on this site keeps the client router: its page is swapped in place and read again", () => {
  const { router, place } = setUp();
  goToReturnAddress("/en/data?tab=1", router, place);
  expect(router.replace).toHaveBeenCalledWith("/en/data?tab=1");
  expect(router.refresh).toHaveBeenCalled();
  expect(place.replace).not.toHaveBeenCalled();
  goToReturnAddress("https://development.account.example.com/en", router, place);
  expect(router.replace).toHaveBeenLastCalledWith("https://development.account.example.com/en");
});

// The router would first fetch the other site's page data (an RSC request across origins, which CORS refuses), and
// only then load it: another site of the domain is loaded as a plain navigation from the start.
test("a return to another site of the domain is a plain navigation, never the router", () => {
  const { router, place } = setUp();
  goToReturnAddress("https://development.application.example.com/en/job", router, place);
  expect(place.replace).toHaveBeenCalledWith("https://development.application.example.com/en/job");
  expect(router.replace).not.toHaveBeenCalled();
  expect(router.refresh).not.toHaveBeenCalled();
  goToReturnAddress("https://development.example.com/en", router, place);
  expect(place.replace).toHaveBeenLastCalledWith("https://development.example.com/en");
  expect(router.replace).not.toHaveBeenCalled();
});

test("in the browser, the window's location is used", () => {
  const replace = vi.fn();
  vi.stubGlobal("location", { href: ACCOUNT, replace });
  const router = { replace: vi.fn(), refresh: vi.fn() };
  goToReturnAddress("https://development.application.example.com/en/job", router);
  expect(replace).toHaveBeenCalledWith("https://development.application.example.com/en/job");
  vi.unstubAllGlobals();
});

// Signing in sets the session's cookie, so the sign-in page is drawn again signed in and jumps too: a second plain
// navigation to the same address would cancel the first one already on its way (a request aborted).
test("a plain navigation already on its way to that address isn't started again", () => {
  const { router, place } = setUp();
  goToReturnAddress("https://development.application.example.com/en/job", router, place);
  goToReturnAddress("https://development.application.example.com/en/job", router, place);
  expect(place.replace).toHaveBeenCalledTimes(1);
  goToReturnAddress("https://development.example.com/en", router, place);
  expect(place.replace).toHaveBeenCalledTimes(2);
});
