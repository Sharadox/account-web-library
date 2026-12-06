import type { SvgCheck, SvgRefusal } from "@sharadox/account-web-library/svg-check/type";

/** The drawing elements an SVG may use: no scripts, foreign content, animations, links or metadata. */
const ALLOWED_ELEMENTS = new Set([
  "svg",
  "g",
  "defs",
  "desc",
  "title",
  "symbol",
  "use",
  "image",
  "switch",
  "view",
  "style",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "textPath",
  "linearGradient",
  "radialGradient",
  "stop",
  "pattern",
  "clipPath",
  "mask",
  "marker",
  "filter",
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feConvolveMatrix",
  "feDiffuseLighting",
  "feDisplacementMap",
  "feDistantLight",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feImage",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "fePointLight",
  "feSpecularLighting",
  "feSpotLight",
  "feTile",
  "feTurbulence",
]);

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Thrown while reading, to refuse with a reason. */
class Refused extends Error {
  readonly reason: SvgRefusal;
  constructor(reason: SvgRefusal) {
    super(reason);
    this.reason = reason;
  }
}

/** Text with its entities decoded; only XML's five and character references exist. */
function decode(text: string): string {
  return text.replace(/&([^;\s&]*);?/g, (match, name: string) => {
    if (!match.endsWith(";")) throw new Refused("entity");
    if (name in NAMED_ENTITIES) return NAMED_ENTITIES[name]!;
    const numeric = /^#(?:x([0-9a-f]+)|([0-9]+))$/i.exec(name);
    if (!numeric) throw new Refused("entity");
    const codePoint = numeric[1] ? parseInt(numeric[1], 16) : Number(numeric[2]);
    if (codePoint > 0x10ffff) throw new Refused("entity");
    return String.fromCodePoint(codePoint);
  });
}

/** Text as an address reads it: lowercase, without the spaces and control characters browsers skip. */
// eslint-disable-next-line no-control-regex
const squeezed = (text: string) => text.toLowerCase().replace(/[\u0000- ]/g, "");

const DANGEROUS_ADDRESS = /javascript:|vbscript:|data:/;

/** Whether every `url(…)` in the text points inside the file (`#id`). */
function internalUrls(text: string): boolean {
  const squeezedText = squeezed(text);
  for (let start = squeezedText.indexOf("url("); start >= 0; start = squeezedText.indexOf("url(", start + 4)) {
    const end = squeezedText.indexOf(")", start);
    if (end < 0) return false;
    const target = squeezedText.slice(start + 4, end).replace(/^["']|["']$/g, "");
    if (!target.startsWith("#")) return false;
  }
  return true;
}

/** Refuses a style (a `style` attribute or a `<style>` element) that could load or run anything. */
function checkStyle(css: string): void {
  const plain = squeezed(css.replace(/\/\*[\s\S]*?\*\//g, ""));
  if (
    plain.includes("\\") ||
    plain.includes("@import") ||
    plain.includes("expression(") ||
    // Functions that load an address given as a bare string, without url().
    plain.includes("image-set(") ||
    plain.includes("src(") ||
    DANGEROUS_ADDRESS.test(plain) ||
    !internalUrls(plain)
  )
    throw new Refused("style");
}

/** Refuses an attribute that could run or load anything. */
function checkAttribute(name: string, value: string): void {
  if (name.toLowerCase().startsWith("on")) throw new Refused("event-handler");
  if ((name === "href" || name.endsWith(":href")) && !value.trim().startsWith("#"))
    throw new Refused("external-reference");
  if (DANGEROUS_ADDRESS.test(squeezed(value))) throw new Refused("url");
  if (!internalUrls(value)) throw new Refused("external-reference");
  if (name === "style") checkStyle(value);
}

const TAG_NAME = /^[A-Za-z][A-Za-z0-9:_.-]*/;
const ATTRIBUTE = /^\s+([A-Za-z_:][A-Za-z0-9_:.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/;

/** Reads the markup, refusing at the first problem. */
function read(source: string): void {
  const text = source.replace(/^\uFEFF/, "");
  let position = 0;
  const stack: string[] = [];
  let rootSeen = false;
  const skipSpaces = () => {
    while (position < text.length && /\s/.test(text[position]!)) position += 1;
  };
  skipSpaces();
  if (text.startsWith("<?xml ", position) || text.startsWith("<?xml?", position)) {
    const end = text.indexOf("?>", position);
    if (end < 0) throw new Refused("markup");
    position = end + 2;
  }
  while (position < text.length) {
    if (text.startsWith("<!--", position)) {
      const end = text.indexOf("-->", position + 4);
      if (end < 0) throw new Refused("markup");
      position = end + 3;
    } else if (text.startsWith("<!", position)) {
      throw new Refused("declaration");
    } else if (text.startsWith("<?", position)) {
      throw new Refused("processing-instruction");
    } else if (text.startsWith("</", position)) {
      const match = /^<\/([A-Za-z][A-Za-z0-9:_.-]*)\s*>/.exec(text.slice(position));
      if (!match || stack.pop() !== match[1]) throw new Refused("markup");
      position += match[0].length;
    } else if (text[position] === "<") {
      const rest = text.slice(position + 1);
      const name = TAG_NAME.exec(rest)?.[0];
      if (!name) throw new Refused("markup");
      if (name.toLowerCase() === "script") throw new Refused("script");
      if (name.toLowerCase() === "foreignobject") throw new Refused("foreign-object");
      if (!ALLOWED_ELEMENTS.has(name)) throw new Refused("element");
      if (stack.length === 0 && (rootSeen || name !== "svg")) throw new Refused("markup");
      rootSeen = true;
      let cursor = name.length;
      const seen = new Set<string>();
      for (
        let attribute = ATTRIBUTE.exec(rest.slice(cursor));
        attribute;
        attribute = ATTRIBUTE.exec(rest.slice(cursor))
      ) {
        const attributeName = attribute[1]!;
        if (seen.has(attributeName)) throw new Refused("markup");
        seen.add(attributeName);
        checkAttribute(attributeName, decode(attribute[2] ?? attribute[3]!));
        cursor += attribute[0].length;
      }
      const end = /^\s*(\/?)>/.exec(rest.slice(cursor));
      if (!end) throw new Refused("markup");
      if (!end[1]) stack.push(name);
      position += 1 + cursor + end[0].length;
    } else {
      const end = text.indexOf("<", position);
      const content = text.slice(position, end < 0 ? text.length : end);
      if (stack.length === 0 && content.trim() !== "") throw new Refused("markup");
      const decoded = decode(content);
      if (stack.at(-1) === "style") checkStyle(decoded);
      position += content.length;
    }
  }
  if (!rootSeen || stack.length > 0) throw new Refused("markup");
}

/**
 * Whether an SVG is safe to store and show exactly as uploaded. A small strict reader, not a browser: anything it
 * doesn't understand is refused, nothing is ever rewritten. Refused: DOCTYPE, ENTITY and CDATA; processing
 * instructions (but the leading XML declaration); `<script>`, `<foreignObject>`, animations and any element outside
 * the drawing ones; `on…` attributes; `href`s and `url()`s to anything but `#id`; `javascript:`, `vbscript:` and
 * `data:` addresses; styles with `@import`, `expression(`, `image-set(`, `src(`, escapes or external `url()`s;
 * unknown entities; and markup that isn't one balanced `<svg>` root.
 *
 * @example
 * checkSvg('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'); // { safe: false, reason: "script" }
 */
export function checkSvg(text: string): SvgCheck {
  try {
    read(text);
    return { safe: true };
  } catch (error) {
    // Only refusals are thrown while reading.
    return { safe: false, reason: (error as Refused).reason };
  }
}
