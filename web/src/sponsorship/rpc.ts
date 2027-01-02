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

/** A link to an ad picture, logo or clip that works for an hour; the bucket is private. */
export async function adFileUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('sponsor-ads').createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}
