declare module "qrcode-generator" {
  type ErrorCorrectionLevel = "L" | "M" | "Q" | "H";

  interface QrCode {
    addData(data: string): void;
    make(): void;
    getModuleCount(): number;
    isDark(row: number, column: number): boolean;
  }

  interface QrCodeFactory {
    (typeNumber: number, errorCorrectionLevel: ErrorCorrectionLevel): QrCode;
  }

  const qrcode: QrCodeFactory;

  export default qrcode;
}
