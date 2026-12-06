/** Why an SVG was refused. */
export type SvgRefusal =
  /** A DOCTYPE, ENTITY or CDATA section. */
  | "declaration"
  /** A processing instruction other than the leading XML declaration. */
  | "processing-instruction"
  | "script"
  | "foreign-object"
  /** An element outside the allowed drawing elements. */
  | "element"
  /** An `on…` attribute. */
  | "event-handler"
  /** A link or `url()` to anything but an element of the same file. */
  | "external-reference"
  /** A `javascript:`, `vbscript:` or `data:` address. */
  | "url"
  /**
   * A style with `@import`, `expression(`, `image-set(`, `src(`, an escape, a dangerous address or an external `url()`.
   */
  | "style"
  /** An entity other than XML's five and character references. */
  | "entity"
  /** Markup that doesn't parse, or isn't one balanced `<svg>` root. */
  | "markup";

/** Whether an SVG is safe to store and show as it is. */
export type SvgCheck = { safe: true } | { safe: false; reason: SvgRefusal };
