import { expect, test } from "vitest";
import { checkHeadingDescriptions } from "@sharadox/interface-web-library/heading-description-check";

test("every titled section, card and list of the account screens says what it is (the owner's rule)", () => {
  expect(checkHeadingDescriptions("source", { components: ["Card", "AccountSection", "IdentifierList"] })).toEqual([]);
});
