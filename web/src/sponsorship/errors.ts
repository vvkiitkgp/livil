/** Who is reading: the same code can need different words on each dashboard. */
export type Side = 'sponsor' | 'artist';

const FALLBACK = 'Something went wrong. Check your connection and try again.';

/** Every code the sponsorship functions raise for a sponsor or an artist. */
const WORDS: Record<string, string | Record<Side, string>> = {
  not_signed_in: 'You are signed out. Sign in and try again.',
  not_available: 'Sponsorships are not open yet.',
  not_found: 'We could not find that. Reload the page and try again.',
  bad_request: 'Something in this page is out of date. Reload it and try again.',

  not_a_sponsor: 'This login has no sponsor account.',
  confirm_email_first: 'Confirm your email first. We sent you a link.',
  already_on_livil: 'This email already has a Livil account. Use a different email for your sponsor account.',
  bad_company_name: 'Enter your company name, using 2 to 80 ordinary characters.',
  contact_name_missing: 'Enter the name of the person we should contact.',
  logo_not_yours: 'We could not use that logo. Choose the file again.',
  bad_link: 'Enter a full web address that starts with https://',

  premium_needed: 'You need Premium for this.',
  no_dates: 'Choose at least one date.',
  too_many_dates: 'That is too many dates for one request. Choose fewer, then send another request.',
  bad_date: 'One of the dates can no longer be booked. Choose the dates again.',
  option_not_offered: 'The artist no longer offers one of these ads. Check the options again.',
  option_not_for_this_song: 'This kind of ad does not work with this song.',
  price_changed: 'The artist changed a price. Check the new total, then send again.',
  paid_off: 'Paid ads are not open yet. Only free ads can be requested for now.',
  not_enough_money: 'There is not enough money in your wallet.',
  bad_picture: 'We could not use that picture. Choose the file again.',
  bad_preroll: 'We could not use that ad file. It must be about 10 seconds long.',
  bad_message: 'Write a message of up to 100 characters, on one line.',
  key_used: 'This request was already sent. Check My requests before sending it again.',
  song_not_open: {
    sponsor: 'This song no longer takes ads. Choose another song.',
    artist: 'This song can no longer take ads.',
  },
  slot_taken: {
    sponsor: 'Another ad already has one of these dates. Choose the dates again.',
    artist: 'You already accepted an ad for this place on that date. Premium lets you accept several.',
  },
  already_answered: {
    sponsor: 'The artist has already answered, so this request can no longer be cancelled.',
    artist: 'This request is no longer waiting for your answer.',
  },

  not_eligible: 'You cannot take ads yet. Check what is missing on your sponsorship page.',
  song_cannot_earn: 'This song cannot take ads.',
  bad_price: 'Enter a price in whole rupees, within the limit shown.',
  confirm_free: 'Confirm that you want to offer this for free.',
  date_not_open: 'One of these dates has passed. Reload the page and answer again.',
  sponsor_gone: 'This sponsor has closed their account.',
};

/** A sponsorship function said no. `code` is the short word the database raised. */
export class SponsorshipError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'SponsorshipError';
  }
}

export const errorCode = (error: unknown) =>
  error instanceof SponsorshipError ? error.code : null;

/** Words for anything a sponsorship call threw. Never shows the database's own text. */
export function errorText(error: unknown, side: Side): string {
  const code = errorCode(error);
  const words = code !== null && Object.hasOwn(WORDS, code) ? WORDS[code] : undefined;
  if (!words) return FALLBACK;
  return typeof words === 'string' ? words : words[side];
}
