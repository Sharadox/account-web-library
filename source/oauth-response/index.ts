/**
 * An OAuth answer: JSON that no cache keeps (`Cache-Control: no-store`, RFC 6749, 5.1), with any extra headers.
 *
 * @example
 * return oauthResponse({ error: "invalid_grant" }, 400);
 */
export function oauthResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", pragma: "no-cache", ...headers },
  });
}
