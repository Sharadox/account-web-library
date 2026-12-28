import type { DeploymentEnvironment } from "@sharadox/account-web-library/deployment-environment/type";

/**
 * The deployment a site runs as, from Vercel's `VERCEL_ENV`: `production` and `preview` as they are, anything else
 * (unset on a local server, a typo) `development`, so nothing is ever production by mistake. Safe in the browser.
 *
 * @example
 * const environment = deploymentEnvironment(process.env.VERCEL_ENV);
 */
export function deploymentEnvironment(value: string | undefined): DeploymentEnvironment {
  return value === "production" || value === "preview" ? value : "development";
}

/**
 * Whether a deployment is production (only `production` is).
 *
 * @example
 * if (!isProductionEnvironment(environment)) offerTestAccounts();
 */
export function isProductionEnvironment(environment: DeploymentEnvironment): boolean {
  return environment === "production";
}
