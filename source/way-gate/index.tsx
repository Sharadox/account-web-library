"use client";
import { Card } from "@sharadox/interface-web-library/card";
import { useWayRefusal } from "@sharadox/account-web-library/way-refusal";
import styles from "./index.module.scss";
import type { WayGateProperties } from "@sharadox/account-web-library/way-gate/type";

/**
 * Content the account may be prohibited from reading: when it may not (as `WayRefusalProvider` says), a short notice
 * in its place says why; otherwise the content (while that is on its way, the content's own skeleton). The page and
 * its navigation draw as always. The server gives such content no data either.
 *
 * @example
 * <WayGate way={{ action: "account", way: "read" }}><NameCard … /></WayGate>
 */
export function WayGate({ way, children }: WayGateProperties) {
  const { refusal } = useWayRefusal(way);
  if (!refusal) return children;
  return (
    <Card>
      <p role="note" className={styles.notice}>
        {refusal}
      </p>
    </Card>
  );
}
