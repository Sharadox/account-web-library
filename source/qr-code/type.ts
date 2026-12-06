export interface QrCodeProperties {
  /** What it holds (an `otpauth://` address). */
  value: string;
  /** What it is, read aloud ("QR Code"). */
  label: string;
  className?: string;
}
