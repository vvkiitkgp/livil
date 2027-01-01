import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  FlatList,
  ActivityIndicator,
  Image,
  Keyboard,
  type TextInput,
} from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import FormInput from '../../components/FormInput';
import AddBadge from '../../components/AddBadge';
import UsernameBadges from '../../components/UsernameBadges';
import { COLORS } from '../../theme/colors';
import type { RootStackParamList } from '../../navigation/types';
import { searchProfiles, type ProfileSearchResult } from '../../services/tracks';
import {
  searchPosts, feedPostToNowPlaying, fetchPostsByIds, listNewestUploads, type FeedPost,
} from '../../services/posts';
import {
  fetchDiscoverPeople, dismissSuggestion as dismissSuggestionOnServer, type DiscoverPeople,
} from '../../services/searchDiscover';
import { searchAlbums, fetchAlbumsByIds, type AlbumSearchResult } from '../../services/albums';
import { usePlayback } from '../../contexts/PlaybackContext';
import { usePlayFullScreen } from '../../hooks/usePlayFullScreen';
import { useRecentSearches } from '../../hooks/useRecentSearches';
import { useRecentSearchOpens } from '../../hooks/useRecentSearchOpens';
import {
  recordSearchTap, fetchSearchPopularity, type SearchTapKind,
} from '../../services/searchAnalytics';
import { rankSearchResults, type SearchResult } from '../../utils/searchRanking';
import { supabase } from '../../../lib/supabase';
import { Icon } from '../../components/Icon';
import { FLOATING_PLAYER_HEIGHT } from '../../components/FloatingPlayer';
import { SpotifyLogo } from '../../components/SpotifyLogo';
import SpotifyTrackSheet from '../../components/SpotifyTrackSheet';
import {
  SPOTIFY_SEARCH_BUSY, artistLine, rememberSpotifyTrack, searchSpotifyOrFail, useSpotifyAvailability, type SpotifyTrack,
} from '../../services/spotify';
import { useOpenInSpotify } from '../../hooks/useOpenInSpotify';
import { usePeopleCards, type PeopleRow } from '../../hooks/usePeopleCards';
import { PEOPLE_ROW_MAX } from '../../utils/peopleRow';
import { useFeature } from '../../services/featureFlags';
import PeopleYouMayKnowRow from '../../components/PeopleYouMayKnowRow';
import { useRunAfterDismiss } from '../../hooks/useRunAfterDismiss';

const FALLBACK_ACCENTS: [string, string][] = [
  ['#8B3DFF', '#3B1E6E'],
  ['#EC4899', '#8B3DFF'],
  ['#22D3EE', '#3B82F6'],
  ['#F59E0B', '#EF4444'],
];
type NavProp = NativeStackNavigationProp<RootStackParamList>;

/** People per section on the empty screen (verified, new). */
const DISCOVER_PEOPLE = 5;
/** Newest uploads on the empty screen. */
const DISCOVER_SONGS = 4;
/** Spotify rows under the Livil results. Few on purpose — Livil creators come first. */
const SPOTIFY_RESULTS = 5;
/**
 * Slower than the Livil debounce (200ms): Spotify is a second, external call, and firing it
 * on every pause in typing would spend our rate limit on half-typed words.
 */
const SPOTIFY_DEBOUNCE_MS = 450;

/**
 * A row in either list. Headings only ever appear in the empty-box list; the ranked search
 * results are plain `SearchResult`s.
 */
type ListItem =
  | (SearchResult & { note?: string; dismissible?: boolean })
  | { kind: 'heading'; id: string; title: string }
  | { kind: 'people'; id: string; row: PeopleRow };

/** Why a person is suggested. A count only — the server never says which friends. */
const mutualFriendsNote = (n: number) => `${n} mutual ${n === 1 ? 'friend' : 'friends'}`;
const commonArtistsNote = (n: number) =>
  n === 0 ? undefined : `${n} ${n === 1 ? 'artist' : 'artists'} in common`;
const friendFansNote = (n: number) =>
  n === 0 ? undefined : n === 1 ? '1 friend is a fan' : `${n} friends are fans`;

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) { return '?'; }
  if (parts.length === 1) { return parts[0].slice(0, 2).toUpperCase(); }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) { return ''; }
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, '0')}`;
}

/**
 * A song, as a row rather than a post.
 *
 * The feed card is the wrong unit here: searching is scanning, and a card that carries
 * artwork, a caption, a seek bar and four engagement controls fits one result on a phone
 * screen. This shows title, who uploaded it, and their face — enough to tell two versions of
 * the same song apart, which is the actual job.
 *
 * Deliberately NOT a reuse of `DetailView`'s TrackRow: that one is numbered by position in an
 * album or playlist, and a position number is meaningless in a result list.
 */
function TrackRow({
  post,
  index,
  isCurrent,
  onPress,
}: {
  post: FeedPost;
  index: number;
  isCurrent: boolean;
  onPress: () => void;
}) {
  const accents = FALLBACK_ACCENTS[index % FALLBACK_ACCENTS.length]!;
  const art = post.track.coverArtUrl ?? post.track.thumbnailUrl;
  const initial = post.track.title.trim().charAt(0).toUpperCase() || '♪';
  const uploader = post.author.displayName ?? `@${post.author.username}`;
  const duration = formatDuration(post.track.durationSeconds);

  // A border on press, never android_ripple: the ripple is drawn as a rectangle that ignores
  // borderRadius, so on this rounded row it flashed a square box over the corners — the trap
  // CLAUDE.md names. `DetailView`'s row gets away with a ripple because it is square and
  // full-bleed; this one cannot.
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        isCurrent && styles.rowActive,
        pressed && styles.rowPressed,
      ]}
      onPress={onPress}
    >
      {/* Rounded square = a song. Circles are people; a square with a disc badge is an album. */}
      <View style={[styles.trackArt, { backgroundColor: accents[0] }]}>
        <View style={[styles.artAccent, { backgroundColor: accents[1] }]} />
        {art ? (
          <Image source={{ uri: art }} style={StyleSheet.absoluteFill} />
        ) : (
          <Text style={styles.artInitial}>{initial}</Text>
        )}
      </View>

      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, isCurrent && styles.rowTitleActive]} numberOfLines={1}>
          {post.track.title}
        </Text>
        <View style={styles.uploaderLine}>
          {post.author.avatarUrl ? (
            <Image source={{ uri: post.author.avatarUrl }} style={styles.uploaderAvatar} />
          ) : (
            <View style={[styles.uploaderAvatar, styles.uploaderAvatarFallback]}>
              <Text style={styles.uploaderInitial}>{initialsFor(uploader).charAt(0)}</Text>
            </View>
          )}
          <Text style={styles.rowSubtitle} numberOfLines={1}>{uploader}</Text>
        </View>
      </View>

      {duration ? <Text style={styles.duration}>{duration}</Text> : null}
    </Pressable>
  );
}

export default function SearchScreen() {
  const navigation = useNavigation<NavProp>();
  const insets = useSafeAreaInsets();
  const {
    nowPlaying, setQueue, setNowPlaying, requestPlay, markSeekTarget, handlersRef,
  } = usePlayback();
  const openFullScreen = usePlayFullScreen();
  const { recents, remember, forget } = useRecentSearches();
  const { recentOpens, rememberOpen } = useRecentSearchOpens();
  const inputRef = useRef<TextInput>(null);

  const [query, setQuery] = useState('');
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [profiles, setProfiles] = useState<ProfileSearchResult[]>([]);
  const [albums, setAlbums] = useState<AlbumSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  /**
   * The query the rows on screen ANSWER — not the one being typed. The previous rows stay
   * up while the next search loads, so the list can still be scrolled; ranking them by the
   * live text would reshuffle them under the finger on every keystroke.
   */
  const [resultsQuery, setResultsQuery] = useState('');
  const resultsListRef = useRef<FlatList<SearchResult>>(null);
  const [error, setError] = useState('');
  const [meId, setMeId] = useState<string | null>(null);
  /** Bumped on every tab tap purely to remount the pills and replay their entrance. */
  const [replayKey, setReplayKey] = useState(0);
  /** What the empty search box shows instead of a blank screen. */
  const [discover, setDiscover] = useState<DiscoverPeople & { newSongs: FeedPost[] }>(
    { friends: [], people: [], artists: [], newSongs: [] },
  );
  /** The sideways row; without it, the older vertical list of the same people. */
  const peopleOn = useFeature('people_row');
  const people = usePeopleCards(peopleOn ? discover : null);
  const peopleLimit = peopleOn ? PEOPLE_ROW_MAX : DISCOVER_PEOPLE;
  /** `recentOpens`, re-read so anything deleted or now hidden drops out; stored order. */
  const [recentItems, setRecentItems] = useState<SearchResult[]>([]);
  /** Distinct-people-who-opened-it, by entity id. Feeds the ranking; empty is simply zero. */
  const [taps, setTaps] = useState<Record<string, number>>({});

  // ── "On Spotify" (ADR-0027) ────────────────────────────────────────────────
  // Its own section under the Livil results, never mixed into the ranking: Spotify's
  // design rules forbid seating its content among another service's, and mixing would bury
  // Livil creators under the exact-match famous track. Fetched separately from the Livil
  // queries so a slow or failing Spotify call can never delay them or raise the banner.
  const spotify = useSpotifyAvailability();
  const openSpotify = useOpenInSpotify('search');
  const [spotifyResults, setSpotifyResults] = useState<SpotifyTrack[]>([]);
  /** The query `spotifyResults` answer — kept rows outlive the query that fetched them. */
  const [spotifyResultsQuery, setSpotifyResultsQuery] = useState('');
  /**
   * A Spotify search for the CURRENT query is waiting on its debounce or its answer. It
   * starts later than the Livil one (450ms vs 200ms), so without this the screen said
   * "Nothing matches" in between and then grew an "On Spotify" section under the claim.
   */
  const [spotifyPending, setSpotifyPending] = useState(false);
  /** Spotify turned down the search for `spotifyResultsQuery` (not "no matches"). */
  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [spotifySheet, setSpotifySheet] = useState<SpotifyTrack | null>(null);
  const { runAfterDismiss: runAfterSpotifySheet, onDismiss: onSpotifySheetDismiss } = useRunAfterDismiss();

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setMeId(data?.user?.id ?? null);
    });
  }, []);

  /**
   * Tapping the Search tab always starts a fresh search.
   *
   * Listens on the tab navigator rather than using `useFocusEffect`, and the difference
   * matters twice over. `tabPress` fires even when Search is ALREADY the open tab, which is
   * what "whenever I tap it" means — screen focus would not fire at all in that case. And it
   * does NOT fire on returning from a pushed profile, so coming back from a tapped result
   * leaves the query and results alone instead of wiping them and throwing up a keyboard.
   */
  useEffect(() => {
    // On `navigation` itself, NOT `getParent()`. SearchScreen is a direct Tab.Screen, so this
    // IS the tab navigator — the one that emits `tabPress`. Reaching for the parent gets the
    // root stack, which never emits it, and the listener silently never fires.
    const unsubscribe = navigation.addListener('tabPress' as never, () => {
      setQuery('');
      // Remounts the pills so their entrance replays. The tab keeps this screen mounted after
      // the first visit, so without a new key the animation would run exactly once ever.
      setReplayKey(key => key + 1);
      // A frame later: the tab is still settling, and focusing into that gets swallowed on
      // Android often enough to look like the tap did nothing.
      requestAnimationFrame(() => inputRef.current?.focus());
    });
    return unsubscribe;
  }, [navigation]);

  /**
   * One debounce, three queries, in parallel.
   *
   * Previously each tab fetched only when it was the active one, which is why tabs existed at
   * all. With a single list every query has to run every time, so they go together rather
   * than as three independent effects — three effects would produce three loading flickers
   * and three chances to render a half-merged list.
   */
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      setPosts([]);
      setProfiles([]);
      setAlbums([]);
      setResultsQuery('');
      setError('');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    const timer = setTimeout(async () => {
      // `allSettled`, not `all`: one failing service must not blank the other two. A search
      // that finds the song but not the artist is still a useful search.
      const [postsRes, profilesRes, albumsRes] = await Promise.allSettled([
        searchPosts(trimmed, { limit: 20 }),
        searchProfiles(trimmed, { excludeUserIds: meId ? [meId] : [], limit: 20 }),
        searchAlbums(trimmed, 20),
      ]);
      if (cancelled) { return; }

      setPosts(postsRes.status === 'fulfilled' ? postsRes.value : []);
      setProfiles(profilesRes.status === 'fulfilled' ? profilesRes.value : []);
      setAlbums(albumsRes.status === 'fulfilled' ? albumsRes.value : []);
      setResultsQuery(trimmed);

      const failures = [postsRes, profilesRes, albumsRes].filter(r => r.status === 'rejected');
      // Only worth saying when everything failed. One rejected service alongside results is a
      // partial answer, and an error banner over a list that has results reads as a lie.
      setError(failures.length === 3 ? 'Search failed. Check your connection.' : '');
      setLoading(false);
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, meId]);

  /**
   * The empty-box lists. Re-fetched on every tab tap (`replayKey`), so "new" is new as of
   * the tap rather than as of the first visit — the tab keeps this screen mounted.
   *
   * Both halves are fail-safe: a failure leaves that section out, and with every section out
   * the screen falls back to the plain "Discover something new" state it had before.
   */
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchDiscoverPeople(peopleLimit),
      listNewestUploads(DISCOVER_SONGS).catch(() => [] as FeedPost[]),
    ]).then(([found, newSongs]) => {
      if (!cancelled) { setDiscover({ ...found, newSongs }); }
    });
    return () => { cancelled = true; };
  }, [replayKey, peopleLimit]);

  useEffect(() => {
    if (recentOpens.length === 0) {
      setRecentItems([]);
      return;
    }
    let cancelled = false;
    const ids = (kind: 'track' | 'album') => recentOpens.filter(o => o.kind === kind).map(o => o.id);
    Promise.all([
      fetchPostsByIds(ids('track')).catch(() => [] as FeedPost[]),
      fetchAlbumsByIds(ids('album')).catch(() => [] as AlbumSearchResult[]),
    ]).then(([recentPosts, recentAlbums]) => {
      if (cancelled) { return; }
      const postById = new Map(recentPosts.map(p => [p.id, p]));
      const albumById = new Map(recentAlbums.map(a => [a.id, a]));
      // Stored order (newest first) across both kinds; anything unreadable drops out.
      const items: SearchResult[] = [];
      for (const open of recentOpens) {
        if (open.kind === 'track') {
          const post = postById.get(open.id);
          if (post) { items.push({ kind: 'track', id: `recent:${post.id}`, post }); }
        } else {
          const album = albumById.get(open.id);
          if (album) { items.push({ kind: 'album', id: `recent:${album.id}`, album }); }
        }
      }
      setRecentItems(items);
    });
    return () => { cancelled = true; };
  }, [recentOpens]);

  /**
   * Ids are prefixed with the section so a song that is both recent AND new (or a person in
   * two lists) still gets a unique key. Nothing reads `id` back as an entity id here —
   * the rows read `post` / `profile`.
   */
  const discoverItems = useMemo<ListItem[]>(() => {
    const out: ListItem[] = [];
    const section = (key: string, title: string, rows: ListItem[]) => {
      if (rows.length === 0) { return; }
      out.push({ kind: 'heading', id: key, title }, ...rows);
    };
    // No heading of their own: songs and albums opened from search sit under the same
    // "Recent" heading as the search-term pills (the list header), right below them.
    out.push(...recentItems);
    // Mutual friends first; the 'people' fallback (shared taste, then fans) fills the rest,
    // so someone with no friends yet still gets suggestions. The server never puts one
    // person in both lists.
    section('friends', 'People you may know', peopleOn ? (
      people.cards.length > 0 ? [{ kind: 'people', id: 'people-row', row: people }] : []
    ) : [
      ...discover.friends.map(profile => ({
        kind: 'user' as const, id: `friends:${profile.id}`, profile,
        note: mutualFriendsNote(profile.mutualCount),
        dismissible: true,
      })),
      ...discover.people.map(profile => ({
        kind: 'user' as const, id: `people:${profile.id}`, profile,
        note: commonArtistsNote(profile.mutualCount),
        dismissible: true,
      })),
    ].slice(0, DISCOVER_PEOPLE));
    section('artists', 'Suggested artists',
      discover.artists.slice(0, DISCOVER_PEOPLE).map(profile => ({
        kind: 'user' as const, id: `artists:${profile.id}`, profile,
        note: friendFansNote(profile.mutualCount),
        dismissible: true,
      })));
    section('songs', 'New songs',
      discover.newSongs.map(post => ({ kind: 'track' as const, id: `songs:${post.id}`, post })));
    return out;
  }, [recentItems, discover, peopleOn, people]);

  const results = useMemo(
    () => rankSearchResults({ posts, profiles, albums, query: resultsQuery, taps }),
    [posts, profiles, albums, resultsQuery, taps],
  );

  // A new answer starts at its top. Only on a new query's rows — not on the popularity
  // re-rank or the Spotify section arriving, which land while someone may be mid-scroll.
  useEffect(() => {
    resultsListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [resultsQuery]);

  // Keyed on the TRIMMED query: a trailing space is not a new search, so it must not clear
  // the section and fetch the same results again.
  const spotifyQuery = query.trim();
  useEffect(() => {
    // Kept while the next Spotify call is in flight, like the Livil rows: clearing them on
    // every keystroke unmounted the list when Spotify was all there was to show. Whether
    // stale ones are SHOWN is decided below (`visibleSpotify`). Cleared only when this
    // query will not search Spotify at all.
    if (!spotify.search || spotifyQuery.length < 2 || spotifyQuery.startsWith('#')) {
      setSpotifyResults([]);
      setSpotifyResultsQuery('');
      setSpotifyPending(false);
      setSpotifyBusy(false);
      return;
    }
    let cancelled = false;
    setSpotifyPending(true);
    const timer = setTimeout(async () => {
      const found = await searchSpotifyOrFail(spotifyQuery, SPOTIFY_RESULTS).catch(() => null);
      if (cancelled) { return; }
      setSpotifyResults(found ?? []);
      setSpotifyBusy(found === null);
      setSpotifyResultsQuery(spotifyQuery);
      setSpotifyPending(false);
    }, SPOTIFY_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [spotifyQuery, spotify.search]);

  /**
   * Popularity for what is on screen, fetched AFTER the results.
   *
   * Deliberately a second pass rather than part of the debounce: the list renders on the
   * search itself, and the counts re-order it a moment later. Blocking the results on an
   * extra round trip would make every search feel slower to buy an ordering nicety.
   */
  useEffect(() => {
    const trackIds = posts.map(p => p.track.id);
    const albumIds = albums.map(a => a.id);
    const profileIds = profiles.map(p => p.id);
    if (trackIds.length + albumIds.length + profileIds.length === 0) {
      setTaps({});
      return;
    }
    let cancelled = false;
    Promise.all([
      fetchSearchPopularity('track', trackIds),
      fetchSearchPopularity('album', albumIds),
      fetchSearchPopularity('profile', profileIds),
    ]).then(([t, a, p]) => {
      // One map across all three kinds: ids are uuids, so they cannot collide, and the
      // ranking looks up by entity id without caring which kind it was.
      if (!cancelled) { setTaps({ ...t, ...a, ...p }); }
    });
    return () => { cancelled = true; };
  }, [posts, albums, profiles]);

  /**
   * Play a result immediately, replacing whatever was playing.
   *
   * The queue becomes exactly this one track. A search result is not a context the way an
   * album or a playlist is — there is no "rest of the list" the listener asked for — so
   * queueing the other results would have the next thing autoplay something they merely
   * scrolled past.
   *
   * Opens the full-screen player, a beat after playback starts so the floating pill is
   * seen to rise into it.
   *
   * This REVERSES the earlier decision recorded here, which kept results on screen so the
   * next tap was one tap away. That reasoning still holds and is the cost: dismissing the
   * player to get back to the list is now a swipe. It was overridden deliberately — tapping
   * a song should do the same thing everywhere in the app, and a result that plays
   * differently from a feed card is the surprising case. Revert this one call if browsing
   * search results turns out to matter more than the consistency.
   */
  const playTrack = useCallback(
    (post: FeedPost) => {
      const item = feedPostToNowPlaying(post);
      // Clipped reposts start at the clip, not at zero — playing a 30-second excerpt from
      // 0:00 plays the part the reposter cut out.
      const clipStart = post.clipStartSec ?? 0;
      const isCurrent = nowPlaying?.postId === post.id;

      setQueue([item], 0, 'search');

      if (isCurrent && handlersRef.current) {
        // Same track, already loaded — playing OR paused. `setNowPlaying` preserves the refs
        // for an unchanged postId and `requestPlay` no-ops when it is already active, so
        // neither would move it: without this, re-tapping the playing song does nothing and
        // re-tapping a paused one resumes from where it stopped. Tapping a song in a result
        // list means "play this song", never "carry on from the middle".
        markSeekTarget(clipStart);
        handlersRef.current.seek(clipStart);
        handlersRef.current.play();
        return;
      }

      setNowPlaying(item);
      // Before requestPlay, so GAP's onLoad seeks to the start rather than to whatever
      // position the previous track left behind.
      markSeekTarget(clipStart);
      requestPlay(item.postId);
      openFullScreen();
    },
    [setQueue, setNowPlaying, requestPlay, markSeekTarget, handlersRef, nowPlaying?.postId, openFullScreen],
  );

  /**
   * A search is worth remembering once it LEADS somewhere.
   *
   * Recorded when a result is opened, or when the keyboard's search key is pressed — not on
   * typing. Typing "vvk" would otherwise store "v", "vv" and "vvk" and fill all four slots
   * with prefixes of one search, which is the fastest way to make the list useless.
   */
  const onResultOpened = useCallback((kind: SearchTapKind, entityId: string) => {
    // Only a tap on a SEARCH RESULT is a search tap. The empty-box lists are suggestions;
    // counting their taps would feed "most searched" with whatever we chose to suggest.
    if (query.trim()) {
      remember(query);
      // What was OPENED, not what was typed — the signal behind "most searched". Fire and
      // forget: it must not delay the navigation or the playback it is racing.
      recordSearchTap(kind, entityId);
    }
    // Dismiss on the way out. `keyboardShouldPersistTaps="handled"` is what lets a single tap
    // both open the result AND land here — with the default the first tap would be spent
    // closing the keyboard and the row would need tapping twice.
    Keyboard.dismiss();
  }, [remember, query]);

  /**
   * The X on a suggested person or artist. The row leaves at once; the server records the
   * dismissal and THEN the list is re-asked, so the next-best suggestion takes the freed slot
   * without the dismissed account bouncing back. Only the section that was touched is
   * replaced — re-ranking the other one would make the screen shuffle under their thumb.
   */
  const dismissSuggestion = useCallback(async (userId: string, from: 'people' | 'artists') => {
    const without = (list: DiscoverPeople['friends']) => list.filter(p => p.id !== userId);
    setDiscover(d => ({
      ...d, friends: without(d.friends), people: without(d.people), artists: without(d.artists),
    }));
    await dismissSuggestionOnServer(userId);
    const fresh = await fetchDiscoverPeople(peopleLimit);
    // Filtered again in case the write failed: a dismissed account must not reappear in the
    // same visit even if the server never heard about it.
    setDiscover(d => (from === 'artists'
      ? { ...d, artists: without(fresh.artists) }
      : { ...d, friends: without(fresh.friends), people: without(fresh.people) }));
  }, [peopleLimit]);

  const openPerson = useCallback((userId: string) => {
    onResultOpened('profile', userId);
    navigation.navigate('UserProfile', { userId });
  }, [navigation, onResultOpened]);

  const renderItem = useCallback(
    ({ item, index }: { item: ListItem; index: number }) => {
      if (item.kind === 'heading') {
        return <Text style={[styles.recentHeading, styles.sectionHeading]}>{item.title}</Text>;
      }

      if (item.kind === 'people') {
        return (
          <View style={styles.peopleRow}>
            <PeopleYouMayKnowRow
              row={item.row}
              onOpenProfile={openPerson}
              inset={20}
            />
          </View>
        );
      }

      if (item.kind === 'track') {
        return (
          <TrackRow
            post={item.post}
            index={index}
            isCurrent={nowPlaying?.postId === item.post.id}
            onPress={() => {
              onResultOpened('track', item.post.track.id);
              rememberOpen({ kind: 'track', id: item.post.id });
              playTrack(item.post);
            }}
          />
        );
      }

      if (item.kind === 'user') {
        const person = item.profile;
        const name = person.displayName ?? person.username;
        return (
          <Pressable
            onPress={() => {
              onResultOpened('profile', person.id);
              navigation.navigate('UserProfile', { userId: person.id });
            }}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          >
            {/* A circle is a person. The one shape in this list that is not a square. */}
            {person.avatarUrl ? (
              <Image source={{ uri: person.avatarUrl }} style={styles.personAvatar} />
            ) : (
              <View style={[styles.personAvatar, styles.personAvatarFallback]}>
                <Text style={styles.artInitial}>{initialsFor(name)}</Text>
              </View>
            )}
            <View style={styles.rowBody}>
              {/* rowBody is a column, so the name needs a row of its own for the badge to
                  sit beside it rather than under it. */}
              <View style={styles.rowTitleLine}>
                <Text style={styles.rowTitle} numberOfLines={1}>{name}</Text>
                <UsernameBadges userId={person.id} size={15} />
              </View>
              <Text style={styles.rowSubtitle} numberOfLines={1}>
                @{person.username}{'note' in item && item.note ? ` · ${item.note}` : ''}
              </Text>
            </View>
            <AddBadge userId={person.id} size="md" />
            {'dismissible' in item && item.dismissible ? (
              // A sibling of AddBadge, not inside it: tapping X must never send a request.
              <TouchableOpacity
                onPress={() => {
                  void dismissSuggestion(person.id, item.id.startsWith('artists:') ? 'artists' : 'people');
                }}
                hitSlop={{ top: 12, bottom: 12, left: 6, right: 12 }}
                style={styles.dismissButton}
                accessibilityRole="button"
                accessibilityLabel={`Don't suggest ${name} again`}
              >
                <Icon name="close" size={16} color={COLORS.textMuted} />
              </TouchableOpacity>
            ) : null}
          </Pressable>
        );
      }

      const release = item.album;
      const initial = release.title.trim().charAt(0).toUpperCase() || '♪';
      const accents = FALLBACK_ACCENTS[index % FALLBACK_ACCENTS.length]!;
      return (
        <Pressable
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          onPress={() => {
            onResultOpened('album', release.id);
            rememberOpen({ kind: 'album', id: release.id });
            navigation.navigate('AlbumDetail', { albumId: release.id, albumTitle: release.title });
          }}
        >
          {/* Square, like a song — so a disc badge carries the difference. Without it an album
              and a track are the same silhouette, and the row would rely on the subtitle. */}
          <View style={[styles.albumArt, { backgroundColor: accents[0] }]}>
            <View style={[styles.artAccent, { backgroundColor: accents[1] }]} />
            {release.coverArtUrl ? (
              <Image source={{ uri: release.coverArtUrl }} style={StyleSheet.absoluteFill} />
            ) : (
              <Text style={styles.artInitial}>{initial}</Text>
            )}
            <View style={styles.albumPip}>
              <Icon name="disc" size={11} color={COLORS.white} />
            </View>
          </View>
          <View style={styles.rowBody}>
            <Text style={styles.rowTitle} numberOfLines={1}>{release.title}</Text>
            <Text style={styles.rowSubtitle} numberOfLines={1}>
              @{release.uploaderUsername} · {release.trackCount}{' '}
              {release.trackCount === 1 ? 'track' : 'tracks'}
              {release.releaseYear ? ` · ${release.releaseYear}` : ''}
            </Text>
          </View>
          <Icon name="forward" size={20} color={COLORS.textMuted} />
        </Pressable>
      );
    },
    [navigation, nowPlaying?.postId, playTrack, onResultOpened, rememberOpen, dismissSuggestion, openPerson],
  );

  const trimmedQuery = query.trim();
  const searching = loading || spotifyPending;
  /**
   * Spotify rows that answer a different query than the Livil rows are hidden — the previous
   * query's songs must not sit under this query's results — EXCEPT when they are all there
   * is: then they hold the list on screen until their replacement lands.
   */
  const visibleSpotify =
    spotifyResultsQuery === resultsQuery || results.length === 0 ? spotifyResults : [];
  const hasRows = results.length > 0 || visibleSpotify.length > 0;
  /** Spotify refused THIS query — said under the Livil rows, or in place of "Nothing matches". */
  const showSpotifyBusy = spotifyBusy && !spotifyPending && spotifyResultsQuery === trimmedQuery;

  // An ELEMENT (not a function), for the same remount reason as the list header below.
  const spotifySection = showSpotifyBusy ? (
    <View>
      <View style={[styles.sectionHeading, styles.spotifyHeading]}>
        <Text style={[styles.recentHeading, styles.spotifyHeadingText]}>On Spotify</Text>
        <SpotifyLogo size="xs" />
      </View>
      <Text style={[styles.emptyText, styles.spotifyBusyText]}>{SPOTIFY_SEARCH_BUSY}</Text>
    </View>
  ) : visibleSpotify.length > 0 ? (
    <View>
      <View style={[styles.sectionHeading, styles.spotifyHeading]}>
        <Text style={[styles.recentHeading, styles.spotifyHeadingText]}>On Spotify</Text>
        <SpotifyLogo size="xs" />
      </View>
      {visibleSpotify.map(track => (
        <Pressable
          key={track.id}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          onPress={() => { Keyboard.dismiss(); setSpotifySheet(track); }}
          accessibilityRole="button"
          accessibilityLabel={`${track.title} by ${artistLine(track)}, on Spotify`}
        >
          {/* Spotify artwork: small corner radius, nothing drawn on top. */}
          {track.imageUrl ? (
            <Image source={{ uri: track.imageUrl }} style={styles.spotifyArt} />
          ) : (
            <View style={[styles.spotifyArt, styles.spotifyArtEmpty]}>
              <Icon name="musicNote" size={18} color={COLORS.textMuted} />
            </View>
          )}
          <View style={styles.rowBody}>
            <Text style={styles.rowTitle} numberOfLines={1}>{track.title}</Text>
            <Text style={styles.rowSubtitle} numberOfLines={1}>{artistLine(track)}</Text>
          </View>
          <Icon name="externalLink" size={18} color={COLORS.textSecondary} />
        </Pressable>
      ))}
    </View>
  ) : null;

  const recentPills = (
    /* Pills, wrapped — at most four, so they never need to scroll. A vertical list of
       four short words wastes the width and reads as heavier than the thing it is
       shortcutting. */
    <View style={styles.recentWrap}>
      <Text style={styles.recentHeading}>Recent</Text>
      {/* Keyed on the replay counter so a tab tap remounts the whole row and the stagger
          runs again. Entrance animations fire on mount, and the tab navigator keeps this
          screen mounted after the first visit. */}
      {recents.length > 0 ? (
        <View style={styles.pillRow} key={replayKey}>
          {recents.map((term, index) => (
            <Animated.View
              key={term}
              /* Staggered by position, so they arrive one after another rather than all at
                 once. 70ms apart over 260ms each: the last of four has fully landed in
                 under half a second, which is quick enough not to be waited on and slow
                 enough to read as deliberate. */
              entering={FadeInDown.delay(index * 70).duration(260)}
              exiting={FadeOut.duration(140)}
              /* Deleting one pill leaves a hole; this slides the rest closed instead of
                 snapping. Faster than the entrance — a reflow is a consequence, not an
                 event, and should not ask for the same attention. */
              layout={LinearTransition.duration(200)}
            >
              <Pressable
                style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}
                onPress={() => {
                  // Fills the field and nothing else — the search runs on its own, and the
                  // keyboard stays up so the term can be edited rather than retyped.
                  setQuery(term);
                  Keyboard.dismiss();
                }}
              >
                <Icon name="recent" size={13} color={COLORS.textMuted} />
                <Text style={styles.pillText} numberOfLines={1}>{term}</Text>
                {/* No confirmation. Removing one of four entries is not destructive, and a
                    dialog would cost more than retyping the search would. */}
                <TouchableOpacity
                  onPress={() => forget(term)}
                  hitSlop={{ top: 12, bottom: 12, left: 8, right: 12 }}
                  accessibilityLabel={`Remove ${term} from recent searches`}
                >
                  <Icon name="close" size={14} color={COLORS.textMuted} />
                </TouchableOpacity>
              </Pressable>
            </Animated.View>
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Tapping anywhere that is not itself interactive closes the keyboard.
          A Pressable rather than a bare View: it only fires for touches no child claimed, so
          rows, pills and the field keep working untouched. `accessible={false}` keeps it out
          of the screen-reader tree — it is a gesture target, not something to land on. */}
      <Pressable style={styles.container} onPress={Keyboard.dismiss} accessible={false}>
      <View style={styles.header}>
        <Text style={styles.title}>Search</Text>
        <Text style={styles.subtitle}>Songs, artists, and albums</Text>
      </View>

      <View style={styles.inputWrap}>
        <FormInput
          ref={inputRef}
          value={query}
          onChangeText={setQuery}
          placeholder="Search songs, people, albums"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => { remember(query); Keyboard.dismiss(); }}
          trailing={
            query.length > 0 ? (
              <View style={styles.trailingRow}>
                {/* The previous rows stay up while the next search loads, so the "still
                    searching" cue lives here, in a fixed slot that never moves the list. */}
                <View style={styles.refreshing}>
                  {searching && hasRows ? (
                    <ActivityIndicator size="small" color={COLORS.purpleLight} />
                  ) : null}
                </View>
                {/* `FormInput` sets paddingRight:0 on the input whenever a trailing element
                    is present, which means the trailing element owns that gap. Without this
                    the icon sits flat against the field's right edge. */}
                <TouchableOpacity
                  onPress={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  style={styles.clearButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityLabel="Clear search"
                >
                  <Icon name="clear" size={16} color={COLORS.textMuted} />
                </TouchableOpacity>
              </View>
            ) : null
          }
        />
      </View>

      {/* While typing, status sits at the TOP, under the field: centred, it lands behind
          the keyboard on smaller phones and the search looks like it did nothing. */}
      {error ? (
        <View style={styles.topState}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : searching && !hasRows ? (
        // Only when there is nothing to show. Swapping a list that HAS rows for this spinner
        // unmounted it on every keystroke, so it could not be scrolled while a search ran.
        // And while Spotify is pending, "Nothing matches" would be contradicted a moment
        // later by an "On Spotify" section.
        <View style={styles.topState}>
          <ActivityIndicator color={COLORS.purpleLight} />
        </View>
      ) : trimmedQuery.length === 0 && (recents.length > 0 || discoverItems.length > 0) ? (
        <FlatList
          // Distinct keys: same component type in the same slot, so without them clearing
          // the box reused the results list and the suggestions opened scrolled partway down.
          key="discover"
          data={discoverItems}
          keyExtractor={item => `${item.kind}:${item.id}`}
          renderItem={renderItem}
          // An ELEMENT, not a function — a function here is treated as a component type and
          // remounts on every render, which would replay the pills' entrance on each keystroke.
          ListHeaderComponent={recents.length > 0 || recentItems.length > 0 ? recentPills : null}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: 64 + insets.bottom + 56 + FLOATING_PLAYER_HEIGHT + 16 },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        />
      ) : !hasRows && trimmedQuery.length > 0 ? (
        <View style={styles.topState}>
          <Text style={styles.emptyText}>
            {showSpotifyBusy
              ? `Nothing on Livil matches "${trimmedQuery}". ${SPOTIFY_SEARCH_BUSY}`
              : `Nothing matches "${trimmedQuery}".`}
          </Text>
        </View>
      ) : !hasRows ? (
        <View style={styles.centerState}>
          {trimmedQuery.length === 0 ? (
            <>
              <Text style={styles.emptyTitle}>Discover something new</Text>
              <Text style={styles.emptyText}>
                Search a song, an artist, an album — or a #tag.
              </Text>
            </>
          ) : null}
        </View>
      ) : (
        <FlatList
          key="results"
          ref={resultsListRef}
          data={results}
          keyExtractor={item => `${item.kind}:${item.id}`}
          renderItem={renderItem}
          ListFooterComponent={spotifySection}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: 64 + insets.bottom + 56 + FLOATING_PLAYER_HEIGHT + 16 },
          ]}
          keyboardShouldPersistTaps="handled"
          // Scrolling is reading, and reading through a keyboard covering half the screen is
          // the thing it stops you doing.
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        />
      )}
      </Pressable>
      <SpotifyTrackSheet
        track={spotifySheet}
        canRepost={spotify.reposts === true}
        onClose={() => setSpotifySheet(null)}
        onDismiss={onSpotifySheetDismiss}
        onPlay={track => {
          setSpotifySheet(null);
          // After the sheet has gone: "Play" raises the Spotify notice, another modal, and
          // iOS refuses to present it while this sheet is still sliding away.
          runAfterSpotifySheet(() => { void openSpotify(track.id); });
        }}
        onRepost={track => {
          setSpotifySheet(null);
          rememberSpotifyTrack(track);
          navigation.navigate('SpotifyRepost', { spotifyTrackId: track.id });
        }}
      />
    </SafeAreaView>
  );
}

const ART = 52;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 },
  title: { color: COLORS.white, fontSize: 32, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: COLORS.textSecondary, fontSize: 14, marginTop: 2 },
  inputWrap: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
  listContent: { paddingHorizontal: 12, paddingTop: 4 },

  // One row shape for all three kinds — the list reads as one list, and the artwork on the
  // left is what says which kind you are looking at.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
    // Transparent by default so the border can appear without moving anything. Adding a
    // border only on press/active would shift every row by a pixel as you touch it.
    borderWidth: 1,
    borderColor: 'transparent',
  },
  /** Now playing. An outline, not a fill — purple outlines and letters, it never fills. */
  rowActive: { borderColor: COLORS.purple },
  /** Touch feedback: the same border, dimmer. No ripple, no wash, no opacity fade. */
  rowPressed: { borderColor: COLORS.purpleDeep },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowTitle: { color: COLORS.white, fontSize: 15, fontWeight: '600' },
  rowTitleActive: { color: COLORS.purpleLight },
  rowSubtitle: { color: COLORS.textSecondary, fontSize: 12.5, flexShrink: 1 },

  trackArt: {
    width: ART, height: ART, borderRadius: 8,
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
  },
  albumArt: {
    width: ART, height: ART, borderRadius: 8,
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
  },
  personAvatar: { width: ART, height: ART, borderRadius: ART / 2, overflow: 'hidden' },
  personAvatarFallback: {
    backgroundColor: COLORS.surface,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: COLORS.border,
  },
  artAccent: {
    position: 'absolute', right: -ART * 0.3, bottom: -ART * 0.3,
    width: ART, height: ART, borderRadius: ART / 2, opacity: 0.75,
  },
  artInitial: { color: COLORS.white, fontSize: 18, fontWeight: '800' },

  // Small badges rather than labels: a track and an album are the same silhouette otherwise.
  albumPip: {
    position: 'absolute', right: 3, bottom: 3,
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: 'rgba(10,10,15,0.75)',
    alignItems: 'center', justifyContent: 'center',
  },

  uploaderLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  uploaderAvatar: { width: 16, height: 16, borderRadius: 8, overflow: 'hidden' },
  uploaderAvatarFallback: {
    backgroundColor: COLORS.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  uploaderInitial: { color: COLORS.textSecondary, fontSize: 9, fontWeight: '700' },

  duration: { color: COLORS.textMuted, fontSize: 12, fontVariant: ['tabular-nums'] },

  trailingRow: { flexDirection: 'row', alignItems: 'center' },
  /** Fixed size whether or not it spins, so the field's text never shifts. */
  refreshing: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  /** Owns the gap to the field's right edge — FormInput zeroes the input's own padding. */
  clearButton: { paddingHorizontal: 14, paddingVertical: 12 },

  // Inside the list now, whose content already has 12 of horizontal padding: 8 more keeps
  // the pills on the same 20 inset as the header above.
  recentWrap: { paddingHorizontal: 8, paddingTop: 8, paddingBottom: 4 },
  /** Undoes the list's own 12 of padding: the cards slide out to the screen's edges. */
  peopleRow: { marginHorizontal: -12 },
  dismissButton: { paddingLeft: 10, paddingVertical: 6 },
  sectionHeading: { paddingHorizontal: 8, paddingTop: 20, paddingBottom: 6 },
  spotifyHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  spotifyHeadingText: { paddingBottom: 0 },
  // Spotify refused the search: a line under the heading, aligned with the rows.
  spotifyBusyText: { textAlign: 'left', paddingHorizontal: 8, paddingTop: 4, paddingBottom: 8 },
  // Spotify's guideline for artwork on mobile: corners rounded no more than 4px.
  spotifyArt: { width: ART, height: ART, borderRadius: 4, backgroundColor: COLORS.card },
  spotifyArtEmpty: { alignItems: 'center', justifyContent: 'center' },
  recentHeading: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    paddingBottom: 10,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  // Outlined, never filled — the same rule the buttons follow. A filled pill at this size
  // would read as a selected state, and none of these are selected.
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 8,
    paddingLeft: 12,
    paddingRight: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    maxWidth: '100%',
  },
  pillPressed: { borderColor: COLORS.purple },
  pillText: { color: COLORS.white, fontSize: 13.5, flexShrink: 1 },

  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  topState: { alignItems: 'center', paddingTop: 28, paddingHorizontal: 40 },
  emptyTitle: { color: COLORS.white, fontSize: 18, fontWeight: '700', marginBottom: 6 },
  emptyText: { color: COLORS.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  errorText: { color: COLORS.error, fontSize: 14, textAlign: 'center' },
});
