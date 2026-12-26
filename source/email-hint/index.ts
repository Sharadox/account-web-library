/**
 * Enough of an Email to recognize it, not to read it: the first letter of each part and the domain's ending
 * (`a•••@g•••.com`). Shown when the account isn't signed in yet.
 *
 * @example
 * hintEmail("ana.pires@gmail.com"); // "a•••@g•••.com"
 */
export function hintEmail(address: string): string {
  const [local = "", domain = ""] = address.split("@");
  const labels = domain.split(".");
  const ending = labels.length > 1 ? `.${labels.at(-1)}` : "";
  return `${local.slice(0, 1)}•••@${domain.slice(0, 1)}•••${ending}`;
}
