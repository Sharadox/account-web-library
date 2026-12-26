import { expect, test } from "vitest";
import { FILE_TYPES, FILE_USES } from "@sharadox/account-web-library/file-type";

test("the types of files stored, each with its media type, extension and table", () => {
  expect(FILE_TYPES).toEqual([
    { identifier: "png", contentType: "image/png", extension: "png", table: "file_png" },
    { identifier: "jpeg", contentType: "image/jpeg", extension: "jpg", table: "file_jpeg" },
    { identifier: "gif", contentType: "image/gif", extension: "gif", table: "file_gif" },
    { identifier: "webp", contentType: "image/webp", extension: "webp", table: "file_webp" },
    { identifier: "avif", contentType: "image/avif", extension: "avif", table: "file_avif" },
    { identifier: "svg", contentType: "image/svg+xml", extension: "svg", table: "file_svg" },
  ]);
});

test("the uses of files stored, each an area and a thing of it with its table", () => {
  expect(FILE_USES).toEqual([{ area: "account", thing: "avatar", table: "file_account_avatar" }]);
});
