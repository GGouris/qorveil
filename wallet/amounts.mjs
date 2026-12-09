function validateDecimals(d) {
  if (!Number.isInteger(d) || d < 0 || d > 255) throw Error('Invalid decimals');
}
export function formatAmount(amount, decimals) {
  validateDecimals(decimals);
  const digits = String(amount).padStart(decimals + 1, '0');
  return decimals ? digits.slice(0, -decimals) + '.' + digits.slice(-decimals) : digits;
}
export function parseAmount(input, decimals, balance) {
  validateDecimals(decimals);
  const value = input.trim();
  if (!/^\d+(\.\d+)?$/.test(value)) throw Error('Enter a positive decimal amount');
  const [whole, fraction = ''] = value.split('.');
  if (fraction.length > decimals) throw Error('Too many decimal places');
  const amount = BigInt(whole + fraction.padEnd(decimals, '0'));
  if (amount <= 0n || amount > balance || amount > 0xffffffffffffffffn)
    throw Error('Check available balance');
  return amount;
}
