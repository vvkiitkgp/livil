import { supabase } from '../supabase';
import { SponsorshipError } from './errors';
import type { SponsorshipNotification, SponsorshipRequest, Wallet } from './types';

/**
 * Every read and write of sponsorship data: the tables are closed, only functions are open
 * (ADR-0039). Throws a `SponsorshipError`, whose words come from `errorText`.
 */
export async function callSponsorship<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  // `never`: the generated types are older than these functions (20270103000000).
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new SponsorshipError((error as { message: string }).message);
  return data as T;
}

/** One request, for its sponsor or its artist. */
export const fetchRequest = (id: string) =>
  callSponsorship<SponsorshipRequest>('sponsorship_request', { p_request_id: id });

/** Newest first. `before` is the last entry's id, for older ones. */
export const fetchWallet = (before: number | null = null, limit = 50) =>
  callSponsorship<Wallet>('sponsorship_my_wallet', { p_before: before, p_limit: limit });

const WALLET_PAGE = 200;

/** The whole history, because the balance after each entry is worked out from the newest down. */
export async function fetchWholeWallet(): Promise<Wallet> {
  const first = await fetchWallet(null, WALLET_PAGE);
  const entries = [...first.entries];
  for (let page = first; page.entries.length === WALLET_PAGE; ) {
    page = await fetchWallet(entries[entries.length - 1]!.id, WALLET_PAGE);
    entries.push(...page.entries);
  }
  return { ...first, entries };
}

/** Newest first. `before` is the last one's id, for older ones. */
export const fetchSponsorshipNotifications = (before: number | null = null, limit = 30) =>
  callSponsorship<{ unread: number; items: SponsorshipNotification[] }>('sponsorship_my_notifications', {
    p_before: before,
    p_limit: limit,
  });

/** Marks this one and every older one as read. */
export const readSponsorshipNotifications = (upTo: number) =>
  callSponsorship<void>('sponsorship_read_notifications', { p_up_to: upTo });

const pictures = new Map<string, Promise<string>>();

/**
 * An address the page can show for an ad picture, logo or clip; the bucket is private. Pictures
 * are downloaded first: ad blockers hide every <img> with "/sponsor-ad" in its address
 * (EasyList has that rule), and the bucket is called `sponsor-ads`. A file never changes, so
 * each is downloaded once.
 */
export async function adFileUrl(path: string): Promise<string> {
  const bucket = supabase.storage.from('sponsor-ads');
  if (!/\.(jpg|png|webp)$/.test(path)) {
    const { data, error } = await bucket.createSignedUrl(path, 3600);
    if (error) throw error;
    return data.signedUrl;
  }
  let picture = pictures.get(path);
  if (!picture) {
    picture = bucket.download(path).then(({ data, error }) => {
      if (error) throw error;
      return URL.createObjectURL(data);
    });
    pictures.set(path, picture);
    picture.catch(() => pictures.delete(path));
  }
  return picture;
}
