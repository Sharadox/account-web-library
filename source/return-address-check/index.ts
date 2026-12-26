/** Hosts an Application in development may return to over plain http. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Whether an address may be an Application's return address (Sign In with…): absolute https (http only on this
 * computer, for development), no fragment or credentials, at most 2000 characters. Safe in the browser, so a form can
 * check it as it's typed; the server checks it again.
 *
 * @example
 * isReturnAddress("https://shop.example.com/back"); // true
 */
export function isReturnAddress(address: string): boolean {
  if (address.length > 2000 || !URL.canParse(address)) return false;
  const url = new URL(address);
  if (url.hash || url.username || url.password) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
}
