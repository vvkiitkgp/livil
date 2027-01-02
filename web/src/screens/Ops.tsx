import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { sendBadgePush } from '../data/push';
import { formatDate } from '../format';
import { fetchTeamMessages, type TeamMessage } from '../data/teamMessages';
import { exitReasonLabel, fetchExitFeedback, type ExitFeedback } from '../data/exitFeedback';
import { fetchOpsUsers, type OpsUser } from '../data/opsUsers';
import { fetchTopSearchResults, type OpsSearchResult, type OpsSearchKind } from '../data/opsSearch';
import {
  fetchPlayDaily,
  fetchPlaySummary,
  fetchRecentPlays,
  fetchTopPlayed,
  resolveSpotifyTitles,
  type PlayDay,
  type PlaySummary,
  type RecentPlay,
  type SpotifyTrackInfo,
  type TopPlayed,
} from '../data/opsPlays';
import { BarChart } from '../components/BarChart';
import {
  fetchOpsReports,
  markReportReviewed,
  removeRepost,
  type OpsReport,
} from '../data/opsReports';
import { TakedownDialog } from '../components/TakedownDialog';
import { OpsNotifications } from './OpsNotifications';
import { lazyPage } from '../artist/lazyPage';
import { LoadingRows } from '../dash/parts';
import { fetchAdQueue } from '../adReview/api';
import { isRefused } from '../adReview/rules';
import { useLoad } from '../dash/useLoad';
import { useFeature } from '../data/featureFlags';
import {
  claimLabel,
  concernLabel,
  fetchOpsCopyrightScans,
  liveLabel,
  markCopyrightReviewed,
  restoreTrack,
  scopeLabel,
  shortId,
  takeDownTrack,
  type Concern,
  type OpsCopyrightScan,
} from '../data/opsCopyright';
import {
  OPS_BADGES,
  fetchAllBadgeHolders,
  fetchBadgeStatus,
  grantBadge,
  revokeBadge,
  type BadgeStatus,
} from '../data/profileBadges';

// Its own file: every artist's first download includes this page, and few people open the tab.
const AdQueue = lazyPage(() => import('../adReview/AdQueue').then(m => m.AdQueue));

/**
 * Backstage ops.
 *
 * WHY THIS EXISTS: the tables behind this page are all written by someone other than the
 * operator and read by nobody unless a page like this reads them. `waitlist` — this page's
 * original and now removed reason for existing — was created write-only, so four signups
 * sat in Postgres unobserved for thirteen days. Reports repeated the mistake at a worse
 * cost, sitting unread for two months. Every section here is a reader for something that
 * would otherwise accumulate in silence.
 *
 * SECURITY: no privileged credential is involved. Every read and write here goes through
 * the operator's own session against `is_ops()`-gated RLS, so a non-ops visitor loading this
 * URL sees an empty table rather than data. That is why there is no route guard.
 */
/**
 * A takedown, restore or post removal that has been started but not yet confirmed.
 *
 * `resultKey` is the row the outcome gets written back to, and it is NOT the track id:
 * the same track can appear in the copyright queue and the report queue at once, and the
 * operator needs the answer under the row they actually clicked.
 */
type PendingAction = {
  mode: 'takedown' | 'restore' | 'remove';
  /** The track for a takedown or restore; the POST for a remove — it removes one repost. */
  targetId: string;
  title: string;
  idShort: string;
  resultKey: string;
  source: 'copyright' | 'report';
  warning?: string | null;
  impact?: string | null;
};

/**
 * The tabs, in the order an operator should meet them.
 *
 * Grouped by what you came here to DO, not by which table the rows live in — six tables
 * stacked on one page meant scrolling past the queue with a deadline on it to reach the
 * search stats. Moderation leads because it is the only group anyone is waiting on:
 * Reports and Copyright matches are two views of the same question and end in the same
 * two RPCs, so splitting them across tabs would hide half an answer.
 */
const OPS_TABS = [
  { key: 'moderation', label: 'Moderation' },
  { key: 'people', label: 'People' },
  { key: 'inbox', label: 'Inbox' },
  { key: 'ads', label: 'Sponsor ads' },
  { key: 'insights', label: 'Insights' },
  { key: 'notifications', label: 'Notifications' },
] as const;

type OpsTab = (typeof OPS_TABS)[number]['key'];

const DEFAULT_TAB: OpsTab = 'moderation';

/**
 * Which copyright rows are still asking for a human.
 *
 * 'explained' has been answered and 'nothing_live' is inert — neither is work. Reusing the
 * concern the section already ranks by means the badge can never disagree with the order
 * of the list underneath it.
 */
const CONCERNS_WANTING_A_HUMAN = new Set<Concern>([
  'unanswered',
  'reference_mismatch',
  'weak_claim',
]);

/**
 * What a reported Spotify repost is (ADR-0027): artwork, title and artists, and a way to
 * listen in Spotify — Livil cannot play it. The artwork is usually what gets reported.
 * `song` is looked up live and may be missing; the row still says what kind of post it is.
 */
function SpotifyRepostMedia({
  trackId,
  song,
  isComment,
}: {
  trackId: string;
  song: SpotifyTrackInfo | null | undefined;
  isComment: boolean;
}) {
  return (
    <div className="msg__media">
      {song?.imageUrl && <img src={song.imageUrl} alt="" />}
      <div className="msg__mediatext">
        <span className="hint">
          {song ? `${song.title} — ${song.artists}` : 'Spotify song'}
          {isComment ? ' — the Spotify repost this comment is on' : ' · Spotify repost'}
        </span>
        <a
          href={`https://open.spotify.com/track/${encodeURIComponent(trackId)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open in Spotify
        </a>
      </div>
    </div>
  );
}

export function Ops() {
  // The tab lives in the URL, not in state, so a reload and the back button out of
  // /ops/user/:id both return you to the tab you were working in rather than the top of
  // Moderation. Written with replace: true — stepping back through four tab clicks to
  // leave the page would be its own annoyance.
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  // Sponsorships are switched off for everyone until launch, and so is their tab.
  const adsOn = useFeature('sponsorships');
  const tabs = OPS_TABS.filter(t => t.key !== 'ads' || adsOn);
  const ads = useLoad(`ads:${adsOn}`, () => adsOn
    // Null: this account is not ops. A refusal is an answer, not a failed load.
    ? fetchAdQueue().catch((e: unknown) => { if (isRefused(e)) return null; throw e; })
    : Promise.resolve(null));
  const waitingAds = ads.status === 'ready' ? ads.data?.length ?? 0 : 0;
  const tab: OpsTab = tabs.some(t => t.key === tabParam)
    ? (tabParam as OpsTab)
    : DEFAULT_TAB;

  const setTab = useCallback(
    (next: OpsTab) => {
      setSearchParams(
        prev => {
          const params = new URLSearchParams(prev);
          if (next === DEFAULT_TAB) { params.delete('tab'); } else { params.set('tab', next); }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const [messages, setMessages] = useState<TeamMessage[] | null>(null);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [exitFeedback, setExitFeedback] = useState<ExitFeedback[] | null>(null);
  const [exitFeedbackError, setExitFeedbackError] = useState<string | null>(null);
  const [users, setUsers] = useState<OpsUser[] | null>(null);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [searchKind, setSearchKind] = useState<OpsSearchKind>('track');
  const [searchDays, setSearchDays] = useState(30);
  const [topSearched, setTopSearched] = useState<OpsSearchResult[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  // Plays — Livil vs Spotify (ADR-0027). Totals only; nothing here names a listener.
  const [playDays, setPlayDays] = useState(30);
  const [playSummary, setPlaySummary] = useState<PlaySummary | null>(null);
  const [playDaily, setPlayDaily] = useState<PlayDay[] | null>(null);
  const [topLivil, setTopLivil] = useState<TopPlayed[] | null>(null);
  const [topSpotify, setTopSpotify] = useState<TopPlayed[] | null>(null);
  const [recentPlays, setRecentPlays] = useState<RecentPlay[] | null>(null);
  const [spotifyTitles, setSpotifyTitles] =
    useState<Record<string, { title: string; artists: string } | null>>({});
  const [playsError, setPlaysError] = useState<string | null>(null);
  const [reports, setReports] = useState<OpsReport[] | null>(null);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [showReviewed, setShowReviewed] = useState(false);
  const [reportBusyId, setReportBusyId] = useState<string | null>(null);
  // Title, artists and artwork for reported Spotify reposts, by Spotify track id. Looked up
  // live, never stored (ADR-0027); a missing entry just shows "Spotify song".
  const [reportSpotify, setReportSpotify] = useState<Record<string, SpotifyTrackInfo | null>>({});
  // Reports whose post was removed from this screen. The report row is deleted WITH the
  // post, so these are kept on screen until the next load rather than reloaded away — the
  // operator must see the outcome under the row they clicked.
  const [removedReports, setRemovedReports] = useState<Set<string>>(() => new Set());
  const [holders, setHolders] = useState<Record<string, Set<string>> | null>(null);
  const [statuses, setStatuses] = useState<Record<string, BadgeStatus | null>>({});
  /** `${userId}:${badge}` — so one row's two buttons spin independently. */
  const [badgeBusyKey, setBadgeBusyKey] = useState<string | null>(null);
  const [badgeError, setBadgeError] = useState<string | null>(null);

  // Copyright matches. Loaded independently for the same reason as everything else here:
  // one failing RPC must not blank the rest of the page.
  const [scans, setScans] = useState<OpsCopyrightScan[] | null>(null);
  const [scansError, setScansError] = useState<string | null>(null);
  // Same pair of controls as Reports. Reviewed matches leave the default view — most are
  // uploads that were never published, with nothing to act on — but stay one click away,
  // because "what has ever been detected" is still worth being able to read.
  const [showReviewedScans, setShowReviewedScans] = useState(false);
  const [scanBusyId, setScanBusyId] = useState<string | null>(null);

  const loadScans = useCallback(() => {
    setScansError(null);
    fetchOpsCopyrightScans(true, showReviewedScans)
      .then(setScans)
      .catch(e => {
        setScans([]);
        setScansError(e?.message ?? 'Could not load copyright matches.');
      });
  }, [showReviewedScans]);

  const handleScanReviewed = useCallback(
    async (s: OpsCopyrightScan) => {
      setScanBusyId(s.id);
      try {
        await markCopyrightReviewed(s.id, s.reviewedAt === null);
        loadScans();
      } catch (e) {
        setScansError(e instanceof Error ? e.message : 'Could not update that match.');
      } finally {
        setScanBusyId(null);
      }
    },
    [loadScans],
  );

  useEffect(loadScans, [loadScans]);

  const loadReports = useCallback(() => {
    setReportsError(null);
    fetchOpsReports(showReviewed)
      .then(rows => {
        setReports(rows);
        setRemovedReports(new Set());
        const ids = rows.flatMap(r => (r.spotifyTrackId ? [r.spotifyTrackId] : []));
        if (ids.length > 0) {
          void resolveSpotifyTitles(ids).then(found =>
            setReportSpotify(prev => ({ ...prev, ...found })),
          );
        }
      })
      .catch(e => {
        setReports([]);
        setReportsError(e?.message ?? 'Could not load reports.');
      });
  }, [showReviewed]);

  useEffect(loadReports, [loadReports]);


  // Which row is mid-action. Not optimistic: the only honest answer to "did that work" is
  // the one the database returns, and a row that flips to "Taken down" and silently was
  // not is worse than a slow button.
  const [actingId, setActingId] = useState<string | null>(null);

  /**
   * The takedown / restore question, while it is being asked.
   *
   * One piece of state for BOTH queues — the copyright matches and the reports — because
   * they end in the same two RPCs. Two dialogs would be two chances for the wording of a
   * takedown to drift, and the wording is what the creator reads.
   */
  const [pending, setPending] = useState<PendingAction | null>(null);
  // Outcome per ROW, not one banner at the top of the section. The first real use of the
  // actuator put the result in a page-level line the operator never saw, so a takedown
  // that correctly removed nothing read as a broken feature.
  const [rowResult, setRowResult] = useState<Record<string, string>>({});

  const onTakeDown = useCallback((row: OpsCopyrightScan) => {
    const live = row.liveUploads + row.liveReposts;
    setPending({
      mode: 'takedown',
      targetId: row.trackId,
      title: row.trackTitle,
      idShort: shortId(row.trackId),
      resultKey: row.id,
      source: 'copyright',
      // Nothing to remove is almost always a misclick — and it is exactly the misclick
      // that happened, between two rows with the same title. Say so before acting, and
      // name the track id, because the title alone did not distinguish them.
      warning:
        live === 0
          ? 'Nothing is published for this track. Taking it down removes no posts and '
            + 'changes nothing anyone can see — it only marks the track and counts as a '
            + 'strike against the artist. Two uploads can share a title: did you mean a '
            + 'different row?'
          : null,
      impact:
        live === 0
          ? null
          : `This removes ${liveLabel(row)}`
            + (row.liveReposts > 0
              ? " — including other people's reposts, which do NOT come back on restore."
              : '.'),
    });
  }, []);

  const onRestore = useCallback((row: OpsCopyrightScan) => {
    setPending({
      mode: 'restore',
      targetId: row.trackId,
      title: row.trackTitle,
      idShort: shortId(row.trackId),
      resultKey: row.id,
      source: 'copyright',
      impact:
        "The uploader's own post comes back with its caption and clip. Likes, comments "
        + 'and other people\'s reposts do NOT — they were deleted and cannot be recovered.',
    });
  }, []);

  /** Take down the track behind a REPORT. Same two RPCs, different queue. */
  const onReportAction = useCallback((r: OpsReport) => {
    if (!r.trackId) return;
    const down = r.trackTakenDownAt !== null;
    setPending({
      mode: down ? 'restore' : 'takedown',
      targetId: r.trackId,
      title: r.trackTitle ?? '(untitled)',
      idShort: shortId(r.trackId),
      resultKey: `${r.kind}-${r.id}`,
      source: 'report',
      // The reporter already said why. Carrying it in stops the operator retyping it and,
      // more usefully, puts the accusation next to the categories so a mismatch is
      // visible — "reported as spam" against a copyright takedown is worth noticing.
      impact: down
        ? "The uploader's own post comes back. Likes, comments and other people's reposts "
          + 'do NOT.'
        : `Reported as “${r.reason}”. Taking the track down removes the uploader's post `
          + 'and every repost of it.',
    });
  }, []);

  /**
   * Remove just the reported REPOST — Spotify or Livil. A takedown cannot reach a Spotify
   * repost (ADR-0027), and for a Livil one it would also remove the uploader's post and
   * every other repost, when what was reported is usually this reposter's caption. Post
   * reports only — a comment report is about the comment, and its row carries no post id.
   */
  const onRemoveRepost = useCallback((r: OpsReport) => {
    if (r.kind !== 'post' || !r.targetId || r.postKind !== 'repost') return;
    const song = r.spotifyTrackId ? reportSpotify[r.spotifyTrackId] : null;
    const who = r.reportedUsername ? `@${r.reportedUsername}` : 'the poster';
    setPending({
      mode: 'remove',
      targetId: r.targetId,
      title: r.spotifyTrackId
        ? song ? `${song.title} — ${song.artists}` : 'Spotify repost'
        : r.trackTitle ?? '(untitled)',
      idShort: shortId(r.targetId),
      resultKey: `${r.kind}-${r.id}`,
      source: 'report',
      impact: `Reported as “${r.reason}”. Removing it deletes only ${who}'s repost and tells `
        + 'them why'
        + (r.spotifyTrackId
          ? '. '
          : " — the original upload and everyone else's reposts stay, and anyone who saved "
            + 'it to a playlist keeps the song. ')
        + 'This report closes with it; the report and your decision are kept in the '
        + 'moderation ledger.',
    });
  }, [reportSpotify]);

  /**
   * Runs whichever question the dialog was asking.
   *
   * The outcome is written per ROW rather than into a page-level banner: the first version
   * of this put the result in a line at the top of the section that the operator never
   * scrolled to, so a takedown that correctly removed nothing read as a broken feature.
   */
  const runPending = useCallback(
    async (reason: string) => {
      if (!pending) return;
      setActingId(pending.resultKey);
      try {
        if (pending.mode === 'takedown') {
          const removed = await takeDownTrack(pending.targetId, reason);
          setRowResult(r => ({
            ...r,
            [pending.resultKey]:
              removed === 0
                ? 'Marked down. Nothing was published, so nothing was removed.'
                : `Taken down — ${removed} post${removed === 1 ? '' : 's'} removed.`,
          }));
        } else if (pending.mode === 'restore') {
          await restoreTrack(pending.targetId, reason);
          setRowResult(r => ({
            ...r,
            [pending.resultKey]: "Restored — the uploader's post is back.",
          }));
        } else {
          await removeRepost(pending.targetId, reason);
          setRowResult(r => ({
            ...r,
            [pending.resultKey]: 'Removed — the repost is gone and its author was told why.',
          }));
          // NOT reloaded: the report rows were deleted with the post, so a reload would take
          // this answer away with it. Every report of that post is marked; the next load
          // drops them.
          const gone = (reports ?? [])
            .filter(x => x.kind === 'post' && x.targetId === pending.targetId)
            .map(x => `${x.kind}-${x.id}`);
          setRemovedReports(prev => new Set([...prev, pending.resultKey, ...gone]));
          setPending(null);
          return;
        }
        setPending(null);
        // Both queues can show the same track, so both are refreshed whichever one the
        // action was started from.
        loadScans();
        loadReports();
      } catch (e) {
        setRowResult(r => ({
          ...r,
          [pending.resultKey]: (e as Error)?.message ?? 'That did not work.',
        }));
        setPending(null);
      } finally {
        setActingId(null);
      }
    },
    [pending, reports, loadScans, loadReports],
  );

  // Loaded independently of every other section: one failing read must not blank the rest
  // of the page, and the same is_ops() gate covers all of them, so there is nothing to
  // sequence.
  useEffect(() => {
    fetchOpsUsers()
      .then(setUsers)
      .catch(e => {
        setUsers([]);
        setUsersError(e?.message ?? 'Could not load users.');
      });
  }, []);

  // Depends on the roster, so it runs after `users` lands rather than on mount.
  // Deliberately NOT folded into fetchOpsUsers: the roster is a different function
  // with a different shape, and threading badges through it would put award-order
  // columns one join away from a surface that has no business holding them.
  const loadBadges = useCallback((roster: OpsUser[]) => {
    setBadgeError(null);
    Promise.all([
      fetchAllBadgeHolders(roster.map(u => u.id)),
      // One status call per badge: each has its own cap and its own remaining count, and
      // an uncapped badge reports NULL rather than a number.
      Promise.all(OPS_BADGES.map(b => fetchBadgeStatus(b.badge).then(st => [b.badge, st] as const))),
    ])
      .then(([byBadge, statusPairs]) => {
        setHolders(byBadge);
        setStatuses(Object.fromEntries(statusPairs));
      })
      .catch(e => {
        // NULL, not {}. An empty map reads as "nobody holds anything", so every row would
        // offer "Grant First 100" next to people who already have it. Null is the state the
        // cell's "unavailable" branch tests for — matching OpsUser.
        setHolders(null);
        setBadgeError(e?.message ?? 'Could not load badges.');
      });
  }, []);

  useEffect(() => {
    if (users && users.length > 0) loadBadges(users);
  }, [users, loadBadges]);

  // Optimistic would be wrong here: the cap lives in the database, so the only
  // honest answer to "did that work" is the one the grant returns. A button that
  // flips to "First 100" and then silently isn't would be worse than a slow one.
  const handleToggleBadge = useCallback(
    async (u: OpsUser, badge: string, label: string) => {
      if (!holders) return;
      setBadgeBusyKey(`${u.id}:${badge}`);
      setBadgeError(null);
      try {
        const held = holders[badge]?.has(u.id) ?? false;
        const result = held ? await revokeBadge(u.id, badge) : await grantBadge(u.id, badge);
        // Only on a real grant. 'already' means they had it — re-announcing would buzz
        // somebody's phone about news they got days ago — and a revoke is not news we have
        // decided to send at all.
        if (result === 'granted') { void sendBadgePush(u.id, badge, label); }
        if (result === 'full') {
          setBadgeError(
            `Every ${label} slot is held. Revoke one to free it — slots left by deleted accounts cannot be recovered.`,
          );
        }
        if (users) loadBadges(users);
      } catch (e) {
        setBadgeError(e instanceof Error ? e.message : 'Could not change that badge.');
      } finally {
        setBadgeBusyKey(null);
      }
    },
    [holders, users, loadBadges],
  );

  // Optimistic, then reload: the row must leave the open queue the instant it is
  // actioned, or an operator working down a list re-reads rows they just cleared.
  const handleReviewed = useCallback(
    async (r: OpsReport) => {
      setReportBusyId(r.id);
      try {
        await markReportReviewed(r.kind, r.id, r.reviewedAt === null);
        loadReports();
      } catch (e) {
        setReportsError(e instanceof Error ? e.message : 'Could not update that report.');
      } finally {
        setReportBusyId(null);
      }
    },
    [loadReports],
  );

  useEffect(() => {
    setTopSearched(null);
    setSearchError(null);
    fetchTopSearchResults(searchKind, searchDays)
      .then(setTopSearched)
      .catch(e => {
        setTopSearched([]);
        setSearchError(e?.message ?? 'Could not load search analytics.');
      });
  }, [searchKind, searchDays]);

  useEffect(() => {
    let cancelled = false;
    setPlaysError(null);
    setPlaySummary(null);
    setPlayDaily(null);
    setTopLivil(null);
    setTopSpotify(null);
    Promise.all([
      fetchPlaySummary(playDays),
      fetchPlayDaily(playDays),
      fetchTopPlayed('livil', playDays),
      fetchTopPlayed('spotify', playDays),
      fetchRecentPlays(25),
    ])
      .then(async ([summary, daily, livil, spotify, recent]) => {
        if (cancelled) return;
        setPlaySummary(summary);
        setPlayDaily(daily);
        setTopLivil(livil);
        setTopSpotify(spotify);
        setRecentPlays(recent);
        // Spotify rows carry only an id; titles are looked up live (never stored).
        const ids = [
          ...spotify.map(t => t.id),
          ...recent.filter(r => r.spotifyTrackId).map(r => r.spotifyTrackId!),
        ];
        const titles = await resolveSpotifyTitles(ids);
        if (!cancelled) setSpotifyTitles(titles);
      })
      .catch(e => {
        if (cancelled) return;
        setPlaysError(e?.message ?? 'Could not load play stats.');
        setPlaySummary(null);
        setPlayDaily([]);
        setTopLivil([]);
        setTopSpotify([]);
        setRecentPlays([]);
      });
    return () => { cancelled = true; };
  }, [playDays]);

  useEffect(() => {
    fetchTeamMessages()
      .then(setMessages)
      .catch(e => {
        setMessages([]);
        setMessagesError(e?.message ?? 'Could not load messages.');
      });
  }, []);

  useEffect(() => {
    fetchExitFeedback()
      .then(setExitFeedback)
      .catch(e => {
        setExitFeedback([]);
        setExitFeedbackError(e?.message ?? 'Could not load exit answers.');
      });
  }, []);

  // Most-given reason first. Counted over every answer, including people who answered and
  // then kept their account — they still told us what was wrong.
  const exitReasonCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of exitFeedback ?? []) {
      const key = exitReasonLabel(f.reason);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [exitFeedback]);

  /**
   * How much work is waiting behind each tab.
   *
   * Only counts things an operator can finish. A tab with nothing to do shows no number
   * at all rather than a zero, because the point of the badge is to say where to go —
   * and a badge that never moves is one more thing to learn to ignore, which is the
   * habit this page was built to break.
   *
   * Every section still loads on mount, hidden or not. That is deliberate: these numbers
   * have to be true before you click, so deferring a tab's fetch would only trade the
   * scrolling for a dashboard that cannot tell you where the work is.
   */
  const waiting: Record<OpsTab, number> = useMemo(() => ({
    moderation:
      (reports ?? []).filter(r => !r.reviewedAt).length
      + (scans ?? []).filter(
        sc => !sc.takenDownAt && !sc.reviewedAt && CONCERNS_WANTING_A_HUMAN.has(sc.concern),
      ).length,
    ads: waitingAds,
    // Nothing on the other tabs can be finished: the users roster is a reference, messages
    // have no read state, and search stats are never owed a reply.
    people: 0,
    inbox: 0,
    insights: 0,
    notifications: 0,
  }), [reports, scans, waitingAds]);

  /**
   * Reports. The first tab, and the first section in it, on purpose: this is the only
   * queue here with a clock on it. Play's UGC policy expects reports to be acted on, and
   * the queue that gets scrolled past is the queue that rots — which is how post_reports
   * sat unread for two months.
   */
  const renderReports = () => (
    <>
      <header className="page__head">
        <div>
          <p className="kicker">Needs a decision</p>
          <h1 className="display page__title">Reports</h1>
        </div>
        <div className="filters">
          {reports !== null && !showReviewed && (
            <span className="chip" data-active>
              {reports.length} open
            </span>
          )}
          <Button
            variant={showReviewed ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setShowReviewed(v => !v)}
          >
            {showReviewed ? 'Open only' : 'Show reviewed'}
          </Button>
        </div>
      </header>

      {reportsError && (
        <div className="empty panel">
          <p className="empty__title">Could not load reports</p>
          <p className="hint">{reportsError}</p>
        </div>
      )}

      {reports === null && !reportsError && <div className="skeleton skeleton--rows" />}

      {reports !== null && reports.length === 0 && !reportsError && (
        <div className="empty panel">
          <p className="empty__title">{showReviewed ? 'No reports yet' : 'Nothing waiting'}</p>
          <p className="hint">
            Reports from posts, comments and stories all land here. Story reports are kept
            even after the story expires.
          </p>
        </div>
      )}

      {reports !== null && reports.length > 0 && (
        <div className="panel msglist">
          {reports.map(r => (
            <article className="msg" key={`${r.kind}-${r.id}`}>
              <div className="msg__head">
                <span className="badge" data-kind={r.kind}>{r.kind}</span>
                <span className="table__title">{r.reason}</span>
                {r.reportedUsername ? (
                  <span className="hint">on @{r.reportedUsername}</span>
                ) : (
                  <span className="hint">on a deleted account</span>
                )}
                {/* The reported thing can be gone — a deleted post, or a story past
                    its 24 hours — while the report and the reported USER remain. Say
                    so rather than dropping the row. */}
                {!r.targetExists && <span className="badge">content gone</span>}
                {removedReports.has(`${r.kind}-${r.id}`) && (
                  <span className="badge">removed</span>
                )}
                <span className="hint msg__when">{formatDate(r.createdAt)}</span>
              </div>

              <p className="msg__body">
                {r.targetExcerpt || '(nothing to show)'}
              </p>
              {/* What the poster wrote WHEN REPORTED — they may have edited it since. For a
                  repost this is usually what was reported: the song is somebody else's. */}
              {r.postCaption && <p className="msg__body">“{r.postCaption}”</p>}

              {/* THE REPORTED THING, PLAYABLE. Without this the queue was an accusation
                  and a username, and the only honest action was "I looked at some text".
                  `preload="none"` because a page of reports would otherwise open a
                  connection per row on load. A comment report plays the track the comment
                  sits under — the remark is what was reported, but the remark is not
                  judgeable on its own. */}
              {r.mediaUrl && !removedReports.has(`${r.kind}-${r.id}`) && (
                <div className="msg__media">
                  {r.coverUrl && <img src={r.coverUrl} alt="" />}
                  <div className="msg__mediatext">
                    <span className="hint">
                      {r.trackTitle ?? '(untitled)'}
                      {r.kind === 'comment' && ' — the post this comment is on'}
                      {r.kind === 'post' && r.postKind === 'repost' && ' · repost'}
                      {r.trackTakenDownAt && ' · already taken down'}
                    </span>
                    {r.mediaKind === 'video' ? (
                      <video src={r.mediaUrl} controls preload="none" />
                    ) : (
                      <audio src={r.mediaUrl} controls preload="none" />
                    )}
                  </div>
                </div>
              )}

              {/* A SPOTIFY REPOST (ADR-0027) has no Livil media to play, so the track
                  fields above are all null. Show what it is — the artwork is usually what
                  gets reported — and hand off to Spotify to listen. Title and artwork are
                  looked up live; without them the row still says what kind of post it is. */}
              {r.spotifyTrackId && !removedReports.has(`${r.kind}-${r.id}`) && (
                <SpotifyRepostMedia
                  trackId={r.spotifyTrackId}
                  song={reportSpotify[r.spotifyTrackId]}
                  isComment={r.kind === 'comment'}
                />
              )}

              <div className="msg__head">
                <span className="hint">
                  reported by {r.reporterUsername ? `@${r.reporterUsername}` : 'a deleted account'}
                </span>
                {r.reviewedAt && (
                  <span className="hint">
                    reviewed {formatDate(r.reviewedAt)}
                    {r.reviewerUsername ? ` by @${r.reviewerUsername}` : ''}
                  </span>
                )}
                {/* Nothing left to act on once the post is removed: the report row went with
                    it, so "Mark reviewed" would only fail. */}
                {!removedReports.has(`${r.kind}-${r.id}`) && (
                  <div className="filters filters--end">
                    {/* Just this repost. First and the red one on a repost report: what
                        was reported is usually this reposter's own caption, and the
                        takedown beside it would remove the uploader's post and every other
                        repost too. Post reports only: a comment report is about the
                        comment, not the post it sits under. */}
                    {r.kind === 'post' && r.postKind === 'repost' && r.targetExists && (
                      <Button
                        variant="destructive"
                        size="sm"
                        busy={actingId === `${r.kind}-${r.id}`}
                        onClick={() => onRemoveRepost(r)}
                      >
                        Remove repost
                      </Button>
                    )}
                    {/* Only when there is a track to act on. A comment report offers this
                        too — a comment can be reported ON an upload that is itself the
                        problem. On a comment or a repost the label says the WHOLE track,
                        because that is what comes down — the upload and every repost — and
                        not the comment or the repost that was reported. */}
                    {r.trackId && (
                      <Button
                        variant={
                          r.trackTakenDownAt || r.postKind === 'repost' ? 'secondary' : 'destructive'
                        }
                        size="sm"
                        busy={actingId === `${r.kind}-${r.id}`}
                        onClick={() => onReportAction(r)}
                      >
                        {r.trackTakenDownAt
                          ? 'Restore track'
                          : r.kind === 'comment' || r.postKind === 'repost'
                            ? 'Take down the track'
                            : 'Take down'}
                      </Button>
                    )}
                    <Button
                      variant={r.reviewedAt ? 'secondary' : 'primary'}
                      size="sm"
                      disabled={reportBusyId === r.id}
                      onClick={() => handleReviewed(r)}
                    >
                      {r.reviewedAt ? 'Reopen' : 'Mark reviewed'}
                    </Button>
                  </div>
                )}
              </div>

              {/* Per row, not a page-level banner: an operator working down a list never
                  scrolls back up to find out whether the last click did anything. */}
              {rowResult[`${r.kind}-${r.id}`] && (
                <p className="hint">{rowResult[`${r.kind}-${r.id}`]}</p>
              )}

              {r.details && <p className="hint">{r.details}</p>}
            </article>
          ))}
        </div>
      )}
    </>
  );

  const renderCopyright = () => (
    <>
      {/* ── Copyright matches ──────────────────────────────────────────────
          Ordered by how much each row wants a human, not by time: a queue sorted
          newest-first makes an operator read everything to find the one thing that
          matters. A match is NOT a verdict — fingerprinting has real false positives on
          covers, live takes and sampled material — so nothing here is phrased as an
          accusation, and "Never answered" ranks top simply because nobody has explained
          themselves. */}
      <header className="page__head">
        <div>
          <h2 className="page__title">Copyright matches</h2>
          <p className="page__sub">
            Uploads that sound like a known recording, and what the uploader said about
            them. A match is a reason to look, not proof of anything.
          </p>
        </div>
        <div className="filters">
          {scans !== null && !showReviewedScans && (
            <span className="chip" data-active>
              {scans.length} to look at
            </span>
          )}
          <Button
            variant={showReviewedScans ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setShowReviewedScans(v => !v)}
          >
            {showReviewedScans ? 'Hide reviewed' : 'Show reviewed'}
          </Button>
        </div>
      </header>

      {scansError && <p className="error">{scansError}</p>}

      {scans !== null && scans.length === 0 && !scansError && (
        <div className="empty panel">
          <p className="empty__title">{showReviewedScans ? 'No matches yet' : 'Nothing to look at'}</p>
          <p className="hint">
            {showReviewedScans
              ? 'Uploads are checked as they finish. Nothing has matched a known recording.'
              : 'Every match has been reviewed. “Show reviewed” lists them all.'}
          </p>
        </div>
      )}

      {scans !== null && scans.length > 0 && (
        <div className="tablewrap panel">
          <table className="table">
            <thead>
              <tr>
                <th>Upload</th>
                <th>Sounds like</th>
                <th>They said</th>
                <th>Concern</th>
              </tr>
            </thead>
            <tbody>
              {scans.map(s => (
                <tr key={s.id} data-concern={s.concern}>
                  <td>
                    <span className="table__title">{s.trackTitle}</span>
                    <div className="hint">
                      {s.uploaderUsername ? `@${s.uploaderUsername}` : 'unknown'}
                      {' · '}
                      {s.mediaKind ?? 'audio'}
                      {' · '}
                      {formatDate(s.createdAt)}
                    </div>
                    {/* The two facts that would have prevented the first misclick: what
                        is actually serving, and a handle that distinguishes two uploads
                        sharing a title. */}
                    <div className="hint" data-empty={s.liveUploads + s.liveReposts === 0}>
                      {liveLabel(s)}
                    </div>
                    <div className="hint">{shortId(s.trackId)}</div>
                  </td>

                  <td>
                    <span className="table__title">{s.matchedTitle ?? '—'}</span>
                    {s.matchedArtist && <div className="hint">{s.matchedArtist}</div>}
                    {s.matchedIsrc && <div className="hint">ISRC {s.matchedIsrc}</div>}
                  </td>

                  <td>
                    <span className="table__title">{claimLabel(s.claim)}</span>
                    {s.claimBasis && <div className="hint">{s.claimBasis}</div>}
                    {s.claimGrantor && <div className="hint">from {s.claimGrantor}</div>}
                    {s.claimScope && s.claimScope.length > 0 && (
                      <div className="hint">covers {s.claimScope.map(scopeLabel).join(', ')}</div>
                    )}
                    {(s.claimTerritory || s.claimTerm) && (
                      <div className="hint">
                        {[s.claimTerritory, s.claimTerm].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    {s.claimReference && (
                      <div className="hint">
                        ref {s.claimReference}
                        {/* The one automatic check worth making: is the claimant even
                            talking about the recording we matched? Null means one side is
                            absent, which most legitimate creators are — no badge shown. */}
                        {s.referenceMatchesIsrc === true && ' — matches'}
                        {s.referenceMatchesIsrc === false && ' — different recording'}
                      </div>
                    )}
                    {s.claimNote && <div className="hint">&ldquo;{s.claimNote}&rdquo;</div>}
                    {s.answeredAt && <div className="hint">{formatDate(s.answeredAt)}</div>}
                  </td>

                  <td>
                    <span className="badge" data-kind={s.concern}>
                      {s.takenDownAt ? 'Taken down' : concernLabel(s.concern)}
                    </span>

                    {/* The repeat-infringer signal, on the row where the decision is made
                        rather than a screen away. */}
                    {s.uploaderTakedowns > 0 && (
                      <div className="hint">
                        {s.uploaderTakedowns} takedown
                        {s.uploaderTakedowns === 1 ? '' : 's'} for this artist
                      </div>
                    )}

                    {/* Absence is shown rather than rendered as a tick: rows answered
                        before the boxes existed carry neither, and that should be
                        visible. */}
                    {s.claim && s.claim !== 'cancelled' && (
                      <div className="hint">
                        {s.acceptedResponsibility === true && s.grantedStreamingLicence === true
                          ? 'Accepted responsibility · granted streaming'
                          : 'Predates the consent boxes'}
                      </div>
                    )}

                    <div className="rights__actions rights__actions--spaced">
                      {s.takenDownAt ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          busy={actingId === s.id}
                          onClick={() => { void onRestore(s); }}
                        >
                          Restore
                        </Button>
                      ) : (
                        <Button
                          variant="destructive"
                          size="sm"
                          busy={actingId === s.id}
                          onClick={() => { void onTakeDown(s); }}
                        >
                          Take down
                        </Button>
                      )}
                      {/* Bookkeeping, not a verdict: it takes nothing down and tells
                          nobody. It only moves the row out of the default view. */}
                      <Button
                        variant={s.reviewedAt ? 'secondary' : 'ghost'}
                        size="sm"
                        disabled={scanBusyId === s.id}
                        onClick={() => { void handleScanReviewed(s); }}
                      >
                        {s.reviewedAt ? 'Reopen' : 'Mark reviewed'}
                      </Button>
                    </div>

                    {s.reviewedAt && (
                      <div className="hint">
                        reviewed {formatDate(s.reviewedAt)}
                        {s.reviewerUsername ? ` by @${s.reviewerUsername}` : ''}
                      </div>
                    )}

                    {/* The outcome, on the row that produced it. */}
                    {rowResult[s.id] && <div className="hint">{rowResult[s.id]}</div>}

                    {/* Stated plainly. An operator who believes the audio is gone when it
                        is still fetchable would give a rights holder a wrong answer. */}
                    <div className="hint">Files stay online until a purge exists</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );

  const renderUsers = () => (
    <>
      <header className="page__head">
        <div>
          <p className="kicker">Everyone on Livil</p>
          <h1 className="display page__title">Users</h1>
        </div>
        {users !== null && users.length > 0 && (
          <p className="hint">
            {users.length} account{users.length === 1 ? '' : 's'}
            {OPS_BADGES.map(({ badge, label }) => {
              const st = statuses[badge];
              if (!st) { return null; }
              return (
                <span key={badge}>
                  {' · '}
                  {st.live} {label} live
                  {/* Only a capped badge has slots to run out of. Verified reports NULL
                      here, and "0 slots left" would be a lie about an unlimited badge. */}
                  {st.remaining != null
                    && `, ${st.remaining} slot${st.remaining === 1 ? '' : 's'} left`}
                </span>
              );
            })}
          </p>
        )}
      </header>

      {badgeError && (
        <div className="empty panel">
          <p className="empty__title">First 100</p>
          <p className="hint">{badgeError}</p>
        </div>
      )}

      {usersError && (
        <div className="empty panel">
          <p className="empty__title">Could not load users</p>
          <p className="hint">{usersError}</p>
        </div>
      )}

      {users === null && !usersError && <div className="skeleton skeleton--rows" />}

      {users !== null && users.length > 0 && (
        <div className="tablewrap panel">
          <table className="table">
            <thead>
              <tr>
                <th>Artist</th>
                <th>Email</th>
                <th>Joined</th>
                <th className="num">Tracks</th>
                {/* One column, not "fans" and "stars" — follows_kind_check permits only
                    kind='star', so they are the same relationship under a different word. */}
                <th className="num">Stars</th>
                <th className="num">Friends</th>
                {OPS_BADGES.map(({ badge, label }) => <th key={badge}>{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id}>
                  <td>
                    <span className="table__title">{u.displayName ?? 'No name'}</span>
                    {u.username && <div className="hint">@{u.username}</div>}
                  </td>
                  <td>
                    {u.email ? (
                      <a className="hint" href={`mailto:${u.email}`}>
                        {u.email}
                      </a>
                    ) : (
                      <span className="hint">—</span>
                    )}
                  </td>
                  <td>{formatDate(u.createdAt)}</td>
                  {/* The count is the way in to reviewing the work behind it. Zero stays
                      plain text — a link to an empty page is a dead end, not an affordance. */}
                  <td className="num">
                    {u.tracksCount > 0 ? (
                      <Link className="linkish" to={`/ops/user/${u.id}`}>
                        {u.tracksCount}
                      </Link>
                    ) : (
                      u.tracksCount
                    )}
                  </td>
                  <td className="num">{u.starsCount}</td>
                  <td className="num">{u.friendsCount}</td>
                  {OPS_BADGES.map(({ badge, label }) => {
                    const held = holders?.[badge]?.has(u.id) ?? false;
                    const st = statuses[badge];
                    return (
                      <td key={badge}>
                        {holders === null ? (
                          <span className="hint">unavailable</span>
                        ) : (
                          <Button
                            variant={held ? 'secondary' : 'ghost'}
                            size="sm"
                            busy={badgeBusyKey === `${u.id}:${badge}`}
                            // Out of slots, nobody new can be granted — but an existing
                            // holder must still be revocable, or a mistaken grant is
                            // permanent. Hence the holder check, not a flat disable.
                            // `remaining` is null for an uncapped badge, which is not
                            // the same as none left.
                            disabled={!held && st?.remaining != null && st.remaining <= 0}
                            onClick={() => handleToggleBadge(u, badge, label)}
                          >
                            {/* Named, not just "Grant". With two badge columns a bare
                                verb makes you count across the header to know which
                                one you are about to hand out. */}
                            {held ? `Revoke ${label}` : `Grant ${label}`}
                          </Button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );

  const renderMessages = () => (
    <>
      <header className="page__head">
        <div>
          <p className="kicker">The backstage door</p>
          <h1 className="display page__title">Messages</h1>
        </div>
      </header>

      {messagesError && (
        <div className="empty panel">
          <p className="empty__title">Could not load messages</p>
          <p className="hint">{messagesError}</p>
        </div>
      )}

      {messages === null && !messagesError && <div className="skeleton skeleton--rows" />}

      {messages !== null && messages.length === 0 && !messagesError && (
        <div className="empty panel">
          <p className="empty__title">Nothing yet</p>
          <p className="hint">
            Artists can write in from the studio — the avatar menu, &ldquo;Message the
            team&rdquo;.
          </p>
        </div>
      )}

      {messages !== null && messages.length > 0 && (
        <div className="panel msglist">
          {messages.map(m => (
            <article className="msg" key={m.id}>
              <div className="msg__head">
                <span className="table__title">
                  {m.senderName ?? m.senderUsername ?? 'Deleted account'}
                </span>
                {m.senderUsername && <span className="hint">@{m.senderUsername}</span>}
                {m.senderEmail && (
                  /* mailto, because replying IS the workflow — there is no reply path in the
                     product by design, so the address has to be one click from the message. */
                  <a className="hint" href={`mailto:${m.senderEmail}?subject=Re: your message to Livil`}>
                    {m.senderEmail}
                  </a>
                )}
                <span className="hint msg__when">{formatDate(m.createdAt)}</span>
              </div>
              {/* Whitespace preserved: people write in paragraphs, and collapsing them turns
                  a considered message into a wall. */}
              <p className="msg__body">{m.body}</p>
            </article>
          ))}
        </div>
      )}
    </>
  );

  const renderExitFeedback = () => (
    <>
      <header className="page__head">
        <div>
          <p className="kicker">On the way out</p>
          <h1 className="display page__title">Why people left</h1>
        </div>
      </header>

      {exitFeedbackError && (
        <div className="empty panel">
          <p className="empty__title">Could not load exit answers</p>
          <p className="hint">{exitFeedbackError}</p>
        </div>
      )}

      {exitFeedback === null && !exitFeedbackError && <div className="skeleton skeleton--rows" />}

      {exitFeedback !== null && exitFeedback.length === 0 && !exitFeedbackError && (
        <div className="empty panel">
          <p className="empty__title">Nobody has answered yet</p>
          <p className="hint">
            The app asks — optionally — when someone deletes their account. Skipping it
            leaves nothing here.
          </p>
        </div>
      )}

      {exitFeedback !== null && exitFeedback.length > 0 && (
        <>
          <div className="tablewrap panel">
            <table className="table">
              <thead>
                <tr>
                  <th>Reason</th>
                  <th className="num">People</th>
                </tr>
              </thead>
              <tbody>
                {exitReasonCounts.map(([label, n]) => (
                  <tr key={label}>
                    <td><span className="table__title">{label}</span></td>
                    <td className="num">{n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="panel msglist">
            {exitFeedback.map(f => (
              <article className="msg" key={f.id}>
                <div className="msg__head">
                  <span className="table__title">{exitReasonLabel(f.reason)}</span>
                  {f.platform && <span className="hint">{f.platform}</span>}
                  {f.accountAgeDays !== null && (
                    <span className="hint">
                      {f.accountAgeDays === 0 ? 'joined that day' : `${f.accountAgeDays}d on Livil`}
                    </span>
                  )}
                  {/* Anonymous by design, so there is no name to show. A row still linked to
                      an account means they answered and then did not delete. */}
                  {!f.accountDeleted && <span className="hint">answered, kept their account</span>}
                  <span className="hint msg__when">{formatDate(f.createdAt)}</span>
                </div>
                {f.note && <p className="msg__body">{f.note}</p>}
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );

  const spotifyLabel = (id: string | null) => {
    if (!id) return { title: 'Spotify song', sub: null as string | null };
    const t = spotifyTitles[id];
    return t ? { title: t.title, sub: t.artists } : { title: id, sub: 'Spotify track' };
  };

  /**
   * Plays: what was listened to IN Livil vs handed off TO Spotify. Livil plays are counted
   * plays (the same number the app shows); a Spotify "open" is a confirmed hand-off — Livil
   * cannot see what happens in Spotify after that. People = distinct listeners, the number
   * to read first.
   */
  const renderPlays = () => {
    const playMax = Math.max(0, ...(playDaily ?? []).flatMap(d => [d.livil, d.spotify]));
    const bars = (pick: (d: PlayDay) => number, noun: string) =>
      (playDaily ?? []).map(d => ({
        label: d.day.slice(5),
        value: pick(d),
        hint: `${d.day}: ${pick(d)} ${noun}`,
      }));
    const topTable = (rows: TopPlayed[] | null, source: 'livil' | 'spotify') =>
      rows === null ? (
        <div className="skeleton skeleton--rows" />
      ) : rows.length === 0 ? (
        <p className="hint">Nothing in this window yet.</p>
      ) : (
        <div className="tablewrap">
          <table className="table">
            <thead>
              <tr>
                <th>Song</th>
                <th className="num">People</th>
                <th className="num">{source === 'spotify' ? 'Opens' : 'Plays'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const label = source === 'spotify'
                  ? spotifyLabel(r.id)
                  : { title: r.title ?? 'Deleted', sub: r.subtitle };
                return (
                  <tr key={r.id}>
                    <td>
                      <span className="table__title">{label.title}</span>
                      {label.sub && <div className="hint">{label.sub}</div>}
                    </td>
                    <td className="num">{r.people}</td>
                    <td className="num">{r.plays}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );

    return (
      <>
        <header className="page__head">
          <div>
            <p className="kicker">Listened in Livil vs sent to Spotify</p>
            <h1 className="display page__title">Plays</h1>
          </div>
          <div className="filerow">
            {[7, 30, 365].map(d => (
              <Button
                key={d}
                variant={playDays === d ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setPlayDays(d)}
              >
                {d === 365 ? '1 year' : `${d}d`}
              </Button>
            ))}
          </div>
        </header>

        {playsError && (
          <div className="empty panel">
            <p className="empty__title">Could not load play stats</p>
            <p className="hint">{playsError}</p>
          </div>
        )}

        {/* People lead each pair: fifty listeners once beats one listener fifty times. */}
        <div className="metrics">
          {[
            { label: 'Livil listeners', value: playSummary?.livilPeople, strong: true },
            { label: 'Livil plays', value: playSummary?.livilPlays },
            { label: 'Spotify listeners', value: playSummary?.spotifyPeople, strong: true },
            { label: 'Spotify opens', value: playSummary?.spotifyOpens },
          ].map(m => (
            <div className="metric" key={m.label}>
              <span className="metric__value" data-strong={m.strong || undefined}>
                {m.value === undefined ? '—' : m.value.toLocaleString()}
              </span>
              <span className="metric__label">{m.label}</span>
            </div>
          ))}
        </div>

        {/* Two single-series charts on ONE shared scale rather than one chart with two
            colours: same unit, honest comparison, and no legend to decode. */}
        <section className="panel">
          <div className="panel__head">
            <h2 className="panel__title">Livil plays per day</h2>
          </div>
          {playDaily === null ? <div className="skeleton skeleton--rows" /> : (
            <BarChart bars={bars(d => d.livil, 'plays')} max={playMax} height={120} />
          )}
        </section>
        <section className="panel">
          <div className="panel__head">
            <h2 className="panel__title">Spotify opens per day</h2>
          </div>
          {playDaily === null ? <div className="skeleton skeleton--rows" /> : (
            <BarChart
              bars={bars(d => d.spotify, 'opens')}
              max={playMax}
              height={120}
              emptyLabel="No Spotify opens in this window"
            />
          )}
        </section>

        <section className="panel">
          <div className="panel__head"><h2 className="panel__title">Top on Livil</h2></div>
          {topTable(topLivil, 'livil')}
        </section>
        <section className="panel">
          <div className="panel__head"><h2 className="panel__title">Top sent to Spotify</h2></div>
          {topTable(topSpotify, 'spotify')}
        </section>

        <section className="panel">
          <div className="panel__head">
            <h2 className="panel__title">Recent</h2>
            <span className="hint">Song and time only — never who listened.</span>
          </div>
          {recentPlays === null ? (
            <div className="skeleton skeleton--rows" />
          ) : recentPlays.length === 0 ? (
            <p className="hint">No plays yet.</p>
          ) : (
            <div className="tablewrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Where</th>
                    <th>Song</th>
                  </tr>
                </thead>
                <tbody>
                  {recentPlays.map((r, i) => {
                    const label = r.source === 'spotify'
                      ? spotifyLabel(r.spotifyTrackId)
                      : { title: r.title ?? 'Deleted', sub: r.subtitle };
                    return (
                      <tr key={`${r.at}-${i}`}>
                        <td className="hint">{formatDate(r.at)}</td>
                        <td>
                          <span className="badge" data-kind={r.source}>
                            {r.source === 'spotify' ? `Spotify · ${r.via ?? ''}` : 'Livil'}
                          </span>
                        </td>
                        <td>
                          <span className="table__title">{label.title}</span>
                          {label.sub && <div className="hint">{label.sub}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  };

  const renderSearched = () => (
    <>
      <header className="page__head">
        <div>
          <p className="kicker">What people open from search</p>
          <h1 className="display page__title">Most searched</h1>
        </div>
        <div className="filerow">
          {(['track', 'album', 'profile'] as OpsSearchKind[]).map(k => (
            <Button
              key={k}
              variant={searchKind === k ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setSearchKind(k)}
            >
              {k === 'track' ? 'Songs' : k === 'album' ? 'Albums' : 'People'}
            </Button>
          ))}
          {[7, 30, 365].map(d => (
            <Button
              key={d}
              variant={searchDays === d ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setSearchDays(d)}
            >
              {d === 365 ? 'All time' : `${d}d`}
            </Button>
          ))}
        </div>
      </header>

      {searchError && (
        <div className="empty panel">
          <p className="empty__title">Could not load search analytics</p>
          <p className="hint">{searchError}</p>
        </div>
      )}

      {topSearched === null && !searchError && <div className="skeleton skeleton--rows" />}

      {topSearched !== null && topSearched.length === 0 && !searchError && (
        <div className="empty panel">
          <p className="empty__title">Nothing opened from search yet</p>
          {/* Says which of the two possible reasons it is, because "no data" on a brand new
              metric usually means nobody has shipped the client that records it. */}
          <p className="hint">
            Taps are recorded from the app&apos;s search screen. Nothing in this window yet.
          </p>
        </div>
      )}

      {topSearched !== null && topSearched.length > 0 && (
        <div className="tablewrap panel">
          <table className="table">
            <thead>
              <tr>
                <th>{searchKind === 'profile' ? 'Person' : searchKind === 'album' ? 'Album' : 'Song'}</th>
                {/* People first: it is the number this ranks by. Fifty people opening a song
                    once beats one person opening it fifty times, and showing taps as the
                    headline is how a chart gets read wrong. */}
                <th className="num">People</th>
                <th className="num">Opens</th>
              </tr>
            </thead>
            <tbody>
              {topSearched.map(r => (
                <tr key={r.entityId}>
                  <td>
                    <span className="table__title">{r.title ?? 'Deleted'}</span>
                    {r.subtitle && <div className="hint">{r.subtitle}</div>}
                  </td>
                  <td className="num">{r.people}</td>
                  <td className="num">{r.taps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
  return (
    <div className="page fade-up">
      <nav className="opstabs" aria-label="Ops sections">
        {tabs.map(t => (
          <button
            key={t.key}
            type="button"
            className="opstab"
            // data-active rather than a class list because the whole backstage already
            // styles its selected state that way (see .chip[data-active]).
            data-active={t.key === tab || undefined}
            aria-current={t.key === tab ? 'page' : undefined}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {waiting[t.key] > 0 && <span className="opstab__count">{waiting[t.key]}</span>}
          </button>
        ))}
      </nav>

      {/* One group per tab. The group, not each header, owns the gap between stacked
          sections — `.opsgroup > * + .page__head` — so whichever section happens to be
          first sits tight under the tabs without anyone remembering to say so. */}
      {tab === 'moderation' && (
        <div className="opsgroup">
          {renderReports()}
          {renderCopyright()}
        </div>
      )}

      {tab === 'people' && <div className="opsgroup">{renderUsers()}</div>}

      {tab === 'inbox' && <div className="opsgroup">{renderMessages()}</div>}

      {tab === 'ads' && (
        <Suspense fallback={<LoadingRows />}>
          <AdQueue load={ads} />
        </Suspense>
      )}

      {tab === 'insights' && (
        <div className="opsgroup">
          {renderPlays()}
          {renderSearched()}
          {renderExitFeedback()}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="opsgroup">
          <OpsNotifications />
        </div>
      )}

      {/* One dialog, both queues. It replaces a `window.confirm` stacked in front of a
          `window.prompt` — two questions for one decision, in browser chrome, producing
          whatever was typed in a hurry as the sentence the creator would be shown. */}
      {pending && (
        <TakedownDialog
          mode={pending.mode}
          trackTitle={pending.title}
          trackIdShort={pending.idShort}
          warning={pending.warning}
          impact={pending.impact}
          busy={actingId === pending.resultKey}
          onConfirm={runPending}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
