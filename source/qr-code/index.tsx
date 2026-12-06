import QRCode from "qrcode";
import { classNames } from "@sharadox/web-library/class-name";
import styles from "./index.module.scss";
import type { QrCodeProperties } from "@sharadox/account-web-library/qr-code/type";

/** The quiet zone around the code, in modules. */
const BORDER = 4;

/**
 * A QR code drawn as one SVG path, dark modules on a light square with its quiet zone, so phones read it in any
 * style; it scales to its container.
 *
 * @example
 * <QrCode value={setup.uri} label="QR Code" />
 */
export function QrCode({ value, label, className }: QrCodeProperties) {
  const { size, data } = QRCode.create(value, { errorCorrectionLevel: "M" }).modules;
  let path = "";
  for (let index = 0; index < data.length; index++)
    if (data[index]) path += `M${(index % size) + BORDER} ${Math.floor(index / size) + BORDER}h1v1h-1z`;
  const whole = size + BORDER * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${whole} ${whole}`}
      className={classNames(styles.code, className)}
      shapeRendering="crispEdges"
    >
      <rect width={whole} height={whole} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
