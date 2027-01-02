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

/** Newest first. `before` is the last one's `created_at`, for older ones. */
export const fetchSponsorshipNotifications = (before: string | null = null, limit = 30) =>
  callSponsorship<{ unread: number; items: SponsorshipNotification[] }>('sponsorship_my_notifications', {
    p_before: before,
    p_limit: limit,
  });

/** Marks everything up to and including this moment as read. */
export const readSponsorshipNotifications = (upTo: string) =>
  callSponsorship<void>('sponsorship_read_notifications', { p_up_to: upTo });

/** A link to an ad picture, logo or clip that works for an hour; the bucket is private. */
export async function adFileUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('sponsor-ads').createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}
