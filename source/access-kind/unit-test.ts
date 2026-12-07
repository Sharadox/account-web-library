import { expect, test } from "vitest";
import {
  ACCESS_KINDS,
  CREATABLE_ACCESS_KINDS,
  isAccessKind,
  isCreatableAccessKind,
} from "@sharadox/account-web-library/access-kind";

test("every Access is human, artificial-intelligence or application, in this order", () => {
  expect(ACCESS_KINDS).toEqual(["human", "artificial-intelligence", "application"]);
  for (const kind of ACCESS_KINDS) expect(isAccessKind(kind)).toBe(true);
  for (const value of ["Human", "robot", "", undefined, null, 1]) expect(isAccessKind(value)).toBe(false);
});

test("Create Access makes only artificial-intelligence and application Accesses; signing in makes human ones", () => {
  expect(CREATABLE_ACCESS_KINDS).toEqual(["artificial-intelligence", "application"]);
  expect(isCreatableAccessKind("artificial-intelligence")).toBe(true);
  expect(isCreatableAccessKind("application")).toBe(true);
  for (const value of ["human", "Application", "", undefined]) expect(isCreatableAccessKind(value)).toBe(false);
});
