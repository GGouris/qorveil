export { createCore, Connection, genesis } from './core.mjs';
export { PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
export { formatAmount } from './amounts.mjs';
import qr from 'qrcode-generator';
export function addressQR(value) {
  const matrix = qr(0, 'M');
  matrix.addData(value);
  matrix.make();
  const n = matrix.getModuleCount();
  const dark = (r, c) => r >= 0 && c >= 0 && r < n && c < n && matrix.isDark(r, c);
  const rows = [];
  for (let r = -4; r < n + 4; r += 2) {
    let line = '';
    for (let c = -4; c < n + 4; c++) {
      line += [' ', '▀', '▄', '█'][Number(dark(r, c)) + 2 * Number(dark(r + 1, c))];
    }
    rows.push(line);
  }
  return rows;
}
