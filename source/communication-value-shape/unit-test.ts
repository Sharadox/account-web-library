import { expect, test } from "vitest";
import {
  communicationAddressShape,
  timeZoneShape,
  utcInstantShape,
} from "@sharadox/account-web-library/communication-value-shape";

const ORIGINS = ["https://development.calendar.sharadox.com"];

test("an address is https, on one of the sending Application's origins, at most 2,048 characters", () => {
  const shape = communicationAddressShape(ORIGINS);
  const good = "https://development.calendar.sharadox.com/en/calendar/day";
  expect(shape.safeParse(good)).toEqual({ success: true, data: good });
  const long = `https://development.calendar.sharadox.com/${"a".repeat(2048 - 42)}`;
  expect(long.length).toBe(2048);
  expect(shape.safeParse(long).success).toBe(true);
  for (const bad of [
    `${long}a`,
    "http://development.calendar.sharadox.com/en",
    "https://calendar.sharadox.com/en",
    "https://development.calendar.sharadox.com.example.com/en",
    "https://someone@development.calendar.sharadox.com/en",
    "https://someone:secret@development.calendar.sharadox.com/en",
    "javascript:alert(1)",
    "not an address",
    42,
  ])
    expect(shape.safeParse(bad).success).toBe(false);
});

test("an instant is ISO 8601 in UTC, ending in Z", () => {
  expect(utcInstantShape.safeParse("2027-01-04T14:00:00Z").success).toBe(true);
  expect(utcInstantShape.safeParse("2027-01-04T14:00:00.000Z").success).toBe(true);
  for (const bad of ["2027-01-04T14:00:00+01:00", "2027-01-04T14:00:00", "2027-01-04", "2027-02-30T14:00:00Z", 0])
    expect(utcInstantShape.safeParse(bad).success).toBe(false);
});

test("a time zone is an IANA name the platform knows", () => {
  for (const good of ["UTC", "Europe/Lisbon", "America/Argentina/Buenos_Aires", "Etc/GMT+1"])
    expect(timeZoneShape.safeParse(good).success).toBe(true);
  for (const bad of ["Europe/Nowhere", "+01:00", "", "Europe/Lisbon; drop", "a".repeat(101), 1])
    expect(timeZoneShape.safeParse(bad).success).toBe(false);
});
