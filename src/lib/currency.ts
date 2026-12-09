export const MIN_GATEWAY_AMOUNT_RIAL = 1000;

export function toRial(amount: number | string, currencyCode: string): number {
  const num = Number(amount);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error("Invalid amount");
  }

  const code = currencyCode.trim().toLowerCase();

  if (code === "irr") {
    return Math.round(num);
  }

  if (code === "irt") {
    return Math.round(num * 10);
  }

  throw new Error(`Unsupported currency code for Iranian payment gateways: "${currencyCode}". Expected "irr" or "irt".`);
}

export function toToman(amount: number | string, currencyCode: string): number {
  const rial = toRial(amount, currencyCode);
  return Math.round(rial / 10);
}

export function assertValidGatewayAmount(amountInRial: number): void {
  if (amountInRial < MIN_GATEWAY_AMOUNT_RIAL) {
    throw new Error(
      `Payment amount (${amountInRial} IRR) is below the minimum supported gateway amount (${MIN_GATEWAY_AMOUNT_RIAL} IRR).`
    );
  }
}