import type { WalletEntry } from '../sponsorship/types';

/** Each entry with the balance right after it. `entries` is the whole history, newest first. */
export function runningBalance(
  entries: readonly WalletEntry[],
  balance: number,
): (WalletEntry & { after_paise: number })[] {
  let after = balance;
  return entries.map(e => {
    const row = { ...e, after_paise: after };
    after -= e.amount_paise;
    return row;
  });
}
