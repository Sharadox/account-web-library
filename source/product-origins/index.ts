/**
 * The exact origins of the domain's products on the same branch as the account site (`<prefix>account.<domain>` →
 * `<prefix><product>.<domain>`, the prefix nothing, `development.` or `<feature>.development.`): the list the account
 * site's key routes (`answerKeyRoute`, `answerAccountKey`) accept as `origins`, and its relying party's extra origins
 * (`passkeyRelyingParty`), so a product's page can open the account's keys with the browser's cookies. Never another
 * branch's origin and never a wildcard: production never trusts a preview. Throws for an address that isn't an
 * account site, or a product name that isn't one lowercase label.
 *
 * @example
 * productOrigins("https://development.account.sharadox.com", ["calendar", "credentials"]);
 * // ["https://development.calendar.sharadox.com", "https://development.credentials.sharadox.com"]
 */
export function productOrigins(accountOrigin: string, products: readonly string[]): string[] {
  const { protocol, hostname, port } = new URL(accountOrigin);
  const labels = hostname.split(".");
  const at = labels.length - 3;
  if (at < 0 || labels[at] !== "account") throw new Error(`${hostname} is not an account site`);
  return products.map((product) => {
    if (!/^[a-z\d]+(-[a-z\d]+)*$/.test(product)) throw new Error(`${product} is not a product name`);
    const host = labels.map((label, index) => (index === at ? product : label)).join(".");
    return `${protocol}//${host}${port ? `:${port}` : ""}`;
  });
}
