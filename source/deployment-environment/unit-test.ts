import { expect, test } from "vitest";
import { deploymentEnvironment, isProductionEnvironment } from "@sharadox/account-web-library/deployment-environment";

test("Vercel's environment names, anything else being development", () => {
  expect(deploymentEnvironment("production")).toBe("production");
  expect(deploymentEnvironment("preview")).toBe("preview");
  expect(deploymentEnvironment("development")).toBe("development");
  expect(deploymentEnvironment(undefined)).toBe("development");
  expect(deploymentEnvironment("Production")).toBe("development");
  expect(deploymentEnvironment("prod")).toBe("development");
});

test("only production is production", () => {
  expect(isProductionEnvironment("production")).toBe(true);
  expect(isProductionEnvironment("preview")).toBe(false);
  expect(isProductionEnvironment("development")).toBe(false);
});
