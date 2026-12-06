import type { AuthenticationView } from "@sharadox/account-web-library/authentication-choice/type";
import type { AuthenticationScreenView } from "@sharadox/account-web-library/authentication-screen/type";

/**
 * An Authentication's view as the browser gets it: the same, with its dates as ISO strings (and `sentAt` left out).
 * The site's server actions give it to `AuthenticationScreen`.
 *
 * @example
 * const result = await startAuthentication(server, { identification });
 * return result.status === "started" ? { status: "started", view: authenticationScreenView(result.view) } : result;
 */
export function authenticationScreenView(view: AuthenticationView): AuthenticationScreenView {
  return {
    ...view,
    methods: view.methods.map(({ reference, kind, hint, required, proven, expiresAt, resendAt }) => ({
      reference,
      kind,
      hint,
      required,
      proven,
      ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}),
      ...(resendAt ? { resendAt: resendAt.toISOString() } : {}),
    })),
  };
}
