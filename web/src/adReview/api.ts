/** Livil's side of a sponsor's ad: what waits for a check, and the answer to it (ADR-0039). */
import { errorCode } from '../sponsorship/errors';
import { callSponsorship, fetchRequest } from '../sponsorship/rpc';
import type { SponsorshipRequest } from '../sponsorship/types';

/** Only ops is sent the contact. Missing when the reviewer is also the song's artist. */
export type AdForReview = SponsorshipRequest & {
  contact?: {
    name: string | null;
    phone: string | null;
    gst_number: string | null;
    email: string | null;
  } | null;
};

/** Oldest first, at most 100. Refused for anyone who is not ops. */
export const fetchAdQueue = async (): Promise<AdForReview[]> =>
  (await callSponsorship<{ waiting: AdForReview[] }>('sponsorship_ops_queue')).waiting;

const IS_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * One ad in any state, and the queue behind it. The queue is also the ops check: on its own,
 * `sponsorship_request` answers a sponsor and an artist too. Null when there is nothing here
 * for this person.
 */
export async function fetchAdForReview(
  id: string,
): Promise<{ ad: AdForReview; queue: AdForReview[] } | null> {
  if (!IS_ID.test(id)) return null;
  try {
    const [queue, ad] = await Promise.all([
      fetchAdQueue(),
      fetchRequest(id) as Promise<AdForReview>,
    ]);
    return { ad, queue };
  } catch (e) {
    const code = errorCode(e);
    if (code === 'not_found' || code === 'not_authorised') return null;
    throw e;
  }
}

export const approveAd = (id: string, prerollChecked: boolean) =>
  callSponsorship<void>('sponsorship_ops_review', {
    p_request_id: id,
    p_approve: true,
    p_preroll_checked: prerollChecked,
  });

/** The sponsor is shown `reason` word for word. Also takes back an approval, until the artist answers. */
export const rejectAd = (id: string, reason: string) =>
  callSponsorship<void>('sponsorship_ops_review', {
    p_request_id: id,
    p_approve: false,
    p_reason: reason,
  });
