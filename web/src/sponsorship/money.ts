/** 12345600 paise -> "₹1,23,456". Paise only when there are any. */
export function rupees(paise: number): string {
  const sign = paise < 0 ? '−' : '';
  const value = Math.abs(paise) / 100;
  return `${sign}₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/** An ad price, where zero is a real offer. */
export const priceText = (paise: number) => (paise === 0 ? 'Free' : rupees(paise));
