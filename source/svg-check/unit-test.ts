import { expect, test } from "vitest";
import { checkSvg } from "@sharadox/account-web-library/svg-check";

const svg = (inner: string, attributes = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"${attributes}>${inner}</svg>`;

test("accepts a plain drawing with gradients, filters, styles and inner references", () => {
  const drawing = `\uFEFF<?xml version="1.0" encoding="UTF-8"?>
<!-- An avatar -->
${svg(`
  <title>Ana &amp; Bea &#38; &#x26; &lt;3 &gt; &quot;&apos;</title>
  <defs>
    <linearGradient id="fade"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color='#fff'/></linearGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="1"/></filter>
    <style>.dot { fill: url(#fade); } /* round */</style>
    <path id="shape" d="M0 0h10v10z"/>
  </defs>
  <g filter="url( '#soft' )" style="opacity: 0.5"><circle cx="5" cy="5" r="4" fill="url(#fade)"/></g>
  <use href="#shape"/><use xlink:href="#shape" />
  <text x="1" y="9">Hi</text>
`)}
<!-- the end -->
`;
  expect(checkSvg(drawing)).toEqual({ safe: true });
});

test.each([
  ["a doctype", `<!DOCTYPE svg [<!ENTITY x "y">]>${svg("")}`, "declaration"],
  ["an inner declaration", svg("<!ENTITY x 'y'>"), "declaration"],
  ["CDATA", svg("<style><![CDATA[.a{}]]></style>"), "declaration"],
  ["a processing instruction", svg('<?xml-stylesheet href="x.css"?>'), "processing-instruction"],
  ["a late XML declaration", ` <!-- x --><?xml version="1.0"?>${svg("")}`, "processing-instruction"],
  ["a script", svg("<script>alert(1)</script>"), "script"],
  ["a script in capitals", svg("<SCRIPT>alert(1)</SCRIPT>"), "script"],
  ["foreignObject", svg("<foreignObject><div/></foreignObject>"), "foreign-object"],
  ["an unknown element", svg("<iframe/>"), "element"],
  ["animation", svg('<animate attributeName="href" to="#a"/>'), "element"],
  ["an event handler", svg('<rect onclick="alert(1)"/>'), "event-handler"],
  ["an event handler on the root", svg("", ' onload="alert(1)"'), "event-handler"],
  ["an external use", svg('<use href="other.svg#icon"/>'), "external-reference"],
  ["an external image", svg('<image xlink:href="https://example.com/a.png"/>'), "external-reference"],
  ["a feImage", svg('<filter><feImage href="//example.com/a"/></filter>'), "external-reference"],
  ["a javascript address", svg('<rect fill="javascript:alert(1)"/>'), "url"],
  ["an encoded javascript address", svg('<rect fill="java&#x09;script&#58;alert(1)"/>'), "url"],
  ["a data address", svg('<rect fill="data:text/html,x"/>'), "url"],
  ["an external url()", svg('<rect fill="url(https://example.com/x)"/>'), "external-reference"],
  ["an unclosed url()", svg('<rect fill="url(#a"/>'), "external-reference"],
  ["an import in a style element", svg("<style>@import 'x.css';</style>"), "style"],
  ["an expression in a style attribute", svg('<rect style="width: expression(alert(1))"/>'), "style"],
  ["an external url in a style element", svg("<style>.a { fill: url('https://x/y') }</style>"), "style"],
  ["an escape in a style", svg("<style>@\\69mport 'x';</style>"), "style"],
  [
    "an image set loading by a bare address",
    svg(`<style>svg { background: image-set("https://x/a.png" 1x) }</style>`),
    "style",
  ],
  ["a prefixed image set", svg(`<rect style="background: -webkit-image-set('a.png' 1x)"/>`), "style"],
  ["a src() address", svg(`<style>svg { background: src("https://x/a.png") }</style>`), "style"],
  ["an unknown entity", svg("<text>&nbsp;</text>"), "entity"],
  ["an unknown entity in an attribute", svg('<rect fill="&x;"/>'), "entity"],
  ["a bare ampersand", svg("<text>a & b</text>"), "entity"],
  ["unbalanced tags", svg("<g><rect></g>"), "markup"],
  ["an unclosed root", '<svg xmlns="http://www.w3.org/2000/svg"><g>', "markup"],
  ["a stray closing tag", `${svg("")}</g>`, "markup"],
  ["text after the root", `${svg("")}hello`, "markup"],
  ["a second root", `${svg("")}${svg("")}`, "markup"],
  ["another root", "<g></g>", "markup"],
  ["an element of HTML", "<html></html>", "element"],
  ["a character beyond Unicode", svg("<text>&#x110000;</text>"), "entity"],
  ["text before the root", `hello${svg("")}`, "markup"],
  ["an unquoted attribute", svg("<rect width=5/>"), "markup"],
  ["a repeated attribute", svg('<rect width="1" width="2"/>'), "markup"],
  ["a broken tag", svg("<rect"), "markup"],
  ["a lone angle bracket", svg("<text>a < b</text>"), "markup"],
  ["an unclosed comment", `${svg("")}<!-- x`, "markup"],
  ["a broken XML declaration", '<?xml version="1.0"', "markup"],
  ["nothing", "", "markup"],
])("refuses %s", (_name, text, reason) => {
  expect(checkSvg(text)).toEqual({ safe: false, reason });
});
