/**
 * The origin of the domain's account site on the same branch, from the origin of one of the domain's sites (a
 * product `<prefix><product>.<domain>`, or the main site `<prefix><domain>`, where the prefix is nothing,
 * `development.` or `<feature>.development.`): `<prefix>account.<domain>`. A host with no subdomains to change
 * (`localhost`) stays as it is.
 *
 * @example
 * accountSiteAddress("https://development.calendar.sharadox.com"); // "https://development.account.sharadox.com"
 */
export function accountSiteAddress(origin: string): string {
  const { protocol, hostname, port } = new URL(origin);
  const labels = hostname.split(".");
  if (labels.length < 2) return new URL(origin).origin;
  const prefix = labels.slice(0, -2);
  if (prefix.length > 0 && prefix.at(-1) !== "development") prefix.pop();
  const host = [...prefix, "account", ...labels.slice(-2)].join(".");
  return `${protocol}//${host}${port ? `:${port}` : ""}`;
}
