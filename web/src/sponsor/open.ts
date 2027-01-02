import { studioPath } from '../basePath';

/**
 * Can a stranger reach the sponsor sign-up? Separate from the `sponsorships` flag because the
 * server only tells signed-in people which flags are on. The flag still decides whether an
 * account can be made. `false` closes the page again.
 */
export const SPONSOR_SIGN_UP_OPEN: boolean = true;

/** Is the address bar on a sponsor page? */
export function atSponsorPages(): boolean {
  const root = studioPath('/sponsor');
  const { pathname } = window.location;
  return pathname === root || pathname.startsWith(`${root}/`);
}
