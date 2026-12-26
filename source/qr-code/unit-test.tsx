// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { QrCode } from "@sharadox/account-web-library/qr-code";

afterEach(cleanup);

test("draws the address as a QR code, an image named by its label, with a quiet border", () => {
  render(<QrCode value="otpauth://totp/Example:ana?secret=JBSWY3DPEHPK3PXP" label="QR Code" />);
  const image = screen.getByRole("img", { name: "QR Code" });
  const size = Number(image.getAttribute("viewBox")!.split(" ")[2]);
  expect(size).toBeGreaterThan(21 + 7);
  expect(image.querySelector("path")!.getAttribute("d")).toMatch(/^M\d+ \d+h1v1h-1z/);
});
