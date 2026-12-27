import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

// What runs in the browser never reaches the database: no module a client component imports (a "use client" module,
// and every module it imports, here or through the package's own name) may import kysely, the database library or a
// driver. Type-only imports are erased, so they don't count. A client piece needing a constant takes it from a module
// without the database (role-identifier, access-type-list…), which the server module re-exports.

const SOURCE = resolve("source");
const PACKAGE = "@sharadox/account-web-library/";
const SERVER = /^(kysely|@sharadox\/database-web-library|pg|@neondatabase\/|@electric-sql\/)/;

/** The modules a file imports at run time (type-only imports and exports left out). */
function runtimeImports(path: string): string[] {
  const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const typeOnly =
        clause?.isTypeOnly ||
        (clause &&
          !clause.name &&
          clause.namedBindings &&
          ts.isNamedImports(clause.namedBindings) &&
          clause.namedBindings.elements.length > 0 &&
          clause.namedBindings.elements.every((element) => element.isTypeOnly));
      if (!typeOnly) found.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!node.isTypeOnly) found.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteral(argument)) found.push(argument.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** A specifier of this package (by name or relative) as its file, or null for another package. */
function fileOf(specifier: string, from: string): string | null {
  const base = specifier.startsWith(PACKAGE)
    ? join(SOURCE, specifier.slice(PACKAGE.length))
    : specifier.startsWith(".")
      ? resolve(dirname(from), specifier)
      : null;
  if (!base) return null;
  return [".ts", ".tsx", "/index.ts", "/index.tsx"].map((ending) => base + ending).find(existsSync) ?? null;
}

/** Every server-only import a client module reaches, each with the chain of modules leading to it. */
function serverImportsOf(entry: string): string[] {
  const parent = new Map<string, string | null>([[entry, null]]);
  const queue = [entry];
  const found: string[] = [];
  const chain = (path: string) => {
    const steps: string[] = [];
    for (let at: string | null | undefined = path; at; at = parent.get(at)) steps.unshift(relative(SOURCE, at));
    return steps.join(" → ");
  };
  while (queue.length > 0) {
    const at = queue.shift()!;
    for (const specifier of runtimeImports(at)) {
      if (SERVER.test(specifier)) found.push(`${specifier} via ${chain(at)}`);
      const next = fileOf(specifier, at);
      if (next && !parent.has(next)) {
        parent.set(next, at);
        queue.push(next);
      }
    }
  }
  return found;
}

const clientModules = readdirSync(SOURCE, { recursive: true, encoding: "utf8" })
  .filter((name) => /(^|\/)index\.tsx?$/.test(name))
  .map((name) => join(SOURCE, name))
  .filter((path) => /^\s*["']use client["']/.test(readFileSync(path, "utf8")));

test("there are client modules to check, the Remote account pieces among them", () => {
  expect(clientModules.map((path) => relative(SOURCE, path))).toContain("remote-account/index.tsx");
});

test("the check finds a server import a client module reaches through another module", () => {
  // role/index.ts holds the database's Roles: a client importing it would carry kysely into the browser.
  expect(serverImportsOf(join(SOURCE, "role/index.ts")).some((line) => line.startsWith("kysely"))).toBe(true);
});

test.each(clientModules.map((path) => [relative(SOURCE, path), path]))(
  "%s reaches neither kysely nor the database library",
  (_name, path) => {
    expect(serverImportsOf(path)).toEqual([]);
  },
);
