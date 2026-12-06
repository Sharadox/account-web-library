import { expect, test } from "vitest";
import { findForeignSignature } from "@sharadox/account-web-library/foreign-signature";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((part) => (typeof part === "string" ? [...new TextEncoder().encode(part)] : part)));

test.each([
  ["a zip entry", bytes([1, 2], "PK", [3, 4, 20, 0], "rest"), "zip"],
  ["a zip entry of version 6.3", bytes("PK", [3, 4, 63, 0]), "zip"],
  ["a zip directory end", bytes([9], "PK", [5, 6, 0, 0, 0, 0, 1, 0]), "zip"],
  ["a PDF", bytes([0, 0], "%PDF-1.7"), "pdf"],
  ["a RAR archive", bytes("Rar!", [0x1a, 0x07, 0]), "rar"],
  ["a 7-Zip archive", bytes("7z", [0xbc, 0xaf, 0x27, 0x1c]), "7z"],
  ["an HTML page", bytes([0xff], "<HtMl>"), "html"],
  ["an HTML doctype", bytes("<!DOCTYPE html>"), "html"],
  ["a script", bytes("x<script>alert(1)</script>"), "html"],
  ["a frame", bytes("<iframe src=x>"), "html"],
  ["a body", bytes("<BODY onload=x>"), "html"],
  ["PHP", bytes("<?php echo 1; ?>"), "php"],
])("finds %s", (_name, content, format) => {
  expect(findForeignSignature(content)).toBe(format);
});

test.each([
  ["nothing", bytes()],
  ["plain bytes", bytes([0x89], "PNG", [0, 1, 2, 3])],
  ["a zip-like entry of an impossible version", bytes("PK", [3, 4, 200, 0])],
  ["a zip-like entry of a high version", bytes("PK", [3, 4, 20, 1])],
  ["a zip-like entry of a low version", bytes("PK", [3, 4, 9, 0])],
  ["a cut zip-like entry", bytes("PK", [3, 4])],
  ["a zip-like directory end on another disk", bytes("PK", [5, 6, 1, 0, 0, 0])],
  ["a word that only starts like a tag", bytes("<htm")],
  ["XMP metadata", bytes('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF/></x:xmpmeta>')],
  ["an SVG drawing", bytes('<svg xmlns="http://www.w3.org/2000/svg"><text>body</text></svg>')],
])("finds nothing in %s", (_name, content) => {
  expect(findForeignSignature(content)).toBeUndefined();
});
