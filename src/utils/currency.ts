export const currencies = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
];

/** Used until someone picks a currency in Settings, as in earlier Play releases. */
export const DEFAULT_CURRENCY = 'INR';

export function getCurrencySymbol(code = DEFAULT_CURRENCY): string {
  return currencies.find(c => c.code === code)?.symbol ?? '₹';
}


/** "₹11,700.00": grouped digits, always unsigned. Say the direction in words or with a sign at the call site. */
export function formatMoney(amount: number, code = DEFAULT_CURRENCY): string {
  const digits = code === 'JPY' ? 0 : 2;
  const value = Math.abs(amount).toLocaleString(code === 'INR' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${getCurrencySymbol(code)}${value}`;
}
