import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { DataTable } from '../dash/DataTable';
import {
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHead,
  SearchField,
  SelectField,
  SongCell,
  StatCards,
} from '../dash/parts';
import { PlaysPerDay } from '../dash/PlaysPerDay';
import { useDebounced } from '../dash/useDebounced';
import { useLoad } from '../dash/useLoad';
import { formatDuration, plural } from '../format';
import { AD_OPTIONS, optionName } from '../sponsorship/options';
import { AdOptionList, AdOptionName, Price } from '../sponsorship/parts';
import type { AdOption, SongKind } from '../sponsorship/types';
import { ArtistCard } from './ArtistCard';
import { MAX_SONGS, type SponsorSong } from './api';
import { useSponsor } from './data';
import { Missing, NotYet, songKind } from './parts';
import { filterSongs, lowestPrice, NO_FILTER, type SongFilter } from './rules';

/** What each ad is, in the sponsor's words. */
export function optionInfo(option: AdOption, kind: SongKind): string {
  switch (option) {
    case 'cover':
      return 'Your image on the back of the song’s cover, which turns while the song plays. Tapping it opens your link.';
    case 'pill':
      return 'A small “Sponsored by” label with your image, on screen for the whole song. Tapping it opens your link.';
    case 'notification':
      return 'A phone notification after someone has listened for 10 seconds. Tapping it opens your link.';
    case 'preroll':
      return `Your 10-second ${kind} ad, played right before the song. Listeners can move past it.`;
  }
}

const songPath = (s: SponsorSong) => `/sponsor/songs/${s.track_id}`;

export function SongsPage() {
  const { source } = useSponsor();
  const [filter, setFilter] = useState<SongFilter>(NO_FILTER);
  const typed = filter.search.trim();
  const search = useDebounced(typed);
  const songs = useLoad(`songs:${search}`, () => source.songs(search));
  // While a search runs the last answer stays up, dimmed, so the list does not jump.
  const last = useRef<readonly SponsorSong[] | null>(null);
  if (songs.status === 'ready') last.current = songs.data;
  const shown = last.current;
  const searching = typed !== search || songs.status === 'loading';
  const set = (key: keyof SongFilter) => (value: string) => setFilter(f => ({ ...f, [key]: value }));
  const list = filterSongs(shown ?? [], filter);

  return (
    <>
      <PageHead
        title="Find songs"
        sub="Songs you can advertise on, most played first. Searching by city and by how fast a song is growing is not available yet."
      />
      {!shown && songs.status === 'loading' && <LoadingRows />}
      {!shown && songs.status === 'error' && <ErrorState what="the songs" onRetry={songs.retry} />}
      {shown?.length === 0 && !typed && !searching && (
        <Card>
          <EmptyState icon="music" title="No songs here yet">
            No artist has opened a song for sponsors yet. New ones show here as soon as they do.
          </EmptyState>
        </Card>
      )}
      {shown && (shown.length > 0 || typed || searching) && (
        <>
          <Card>
            <div className="a-filters" data-tour="filters">
              <SelectField
                label="Song type"
                value={filter.kind}
                onChange={set('kind')}
                options={[
                  { value: '', label: 'Any' },
                  { value: 'audio', label: 'Audio songs' },
                  { value: 'video', label: 'Video songs' },
                ]}
              />
              <SelectField
                label="Ad option"
                value={filter.option}
                onChange={set('option')}
                options={[
                  { value: '', label: 'Any' },
                  ...AD_OPTIONS.map(o => ({ value: o, label: optionName(o) })),
                ]}
              />
              <SelectField
                label="Price per day"
                value={filter.max}
                onChange={set('max')}
                options={[
                  { value: '', label: 'Any' },
                  { value: '0', label: 'Free' },
                  { value: '30000', label: 'Up to ₹300' },
                  { value: '50000', label: 'Up to ₹500' },
                ]}
              />
              <SearchField label="Search song or artist" value={filter.search} onChange={set('search')} />
            </div>
            <div className="s-results" aria-busy={searching}>
              {songs.status === 'error' ? (
                <ErrorState what="the songs" onRetry={songs.retry} />
              ) : list.length === 0 ? (
                <EmptyState
                  icon="search"
                  title="No songs match"
                  action={<Button onClick={() => setFilter(NO_FILTER)}>Clear filters</Button>}
                >
                  Try another name or remove a filter.
                </EmptyState>
              ) : (
                <DataTable
                  label="Songs"
                  rows={list}
                  rowKey={s => s.track_id}
                  rowHref={songPath}
                  initialSort={{ key: 'plays', ascending: false }}
                  columns={[
                    {
                      key: 'song',
                      title: 'Song',
                      sortValue: s => s.title.toLowerCase(),
                      cell: s => (
                        <SongCell title={s.title} sub={s.artist_name} coverUrl={s.cover_art_url} to={songPath(s)} />
                      ),
                    },
                    {
                      key: 'kind',
                      title: 'Type',
                      sortValue: s => s.media_kind,
                      cell: s => (s.media_kind === 'audio' ? 'Audio' : 'Video'),
                    },
                    {
                      key: 'plays',
                      title: 'Plays',
                      numeric: true,
                      sortValue: s => s.plays,
                      cell: s => s.plays.toLocaleString(),
                    },
                    {
                      key: 'options',
                      title: 'Ad options',
                      cell: s => <AdOptionList options={Object.keys(s.prices) as AdOption[]} />,
                    },
                    {
                      key: 'price',
                      title: 'Price per day',
                      numeric: true,
                      sortValue: s => lowestPrice(s.prices, filter.option),
                      cell: s => {
                        const low = lowestPrice(s.prices, filter.option)!;
                        const from = !filter.option && Object.values(s.prices).some(p => p > low);
                        return (
                          <span className="a-nowrap">
                            {from && 'from '}
                            <Price paise={low} />
                          </span>
                        );
                      },
                    },
                  ]}
                />
              )}
            </div>
          </Card>
          <p className="hint">
            Plays are counted since the song was posted. An artist’s own plays are included.
            {shown.length >= MAX_SONGS && ` Only the ${MAX_SONGS.toLocaleString()} most played songs are listed.`}
          </p>
        </>
      )}
    </>
  );
}

const BACK = { to: '/sponsor/songs', label: 'Find songs' };

/** One song out of the lists already read: the server has no way to ask for a single one. */
export function useSong() {
  const { source } = useSponsor();
  const { trackId = '' } = useParams();
  const songs = useLoad(`song:${trackId}`, () => source.song(trackId));
  const song = songs.status === 'ready' ? songs.data : undefined;
  return {
    song,
    /** What to show while there is no song. */
    instead:
      songs.status === 'loading' ? (
        <LoadingRows />
      ) : songs.status === 'error' ? (
        <ErrorState what="this song" onRetry={songs.retry} />
      ) : (
        <Missing what="song" to="/sponsor/songs" />
      ),
  };
}

export function SongPage() {
  const { song: s, instead } = useSong();
  if (!s) return instead;
  return (
    <>
      <PageHead
        title={s.title}
        sub={[s.artist_name, songKind(s.media_kind), s.duration_seconds ? formatDuration(s.duration_seconds) : null]
          .filter(Boolean)
          .join(' · ')}
        back={BACK}
      >
        <ButtonLink to={`${songPath(s)}/book`} variant="primary" icon="calendar">
          Book an ad
        </ButtonLink>
      </PageHead>
      <Card>
        <Player song={s} />
      </Card>
      <ArtistCard song={s} />
      <div data-tour="stats">
        <SongStats song={s} />
      </div>
      <RecentPlays song={s} />
      <Card title="Ad options on this song">
        <ul className="a-list">
          {AD_OPTIONS.filter(o => s.prices[o] !== undefined).map(o => (
            <li key={o}>
              <div>
                <b>
                  <AdOptionName option={o} />
                </b>
                <span>{optionInfo(o, s.media_kind)}</span>
              </div>
              <span className="a-nowrap">
                <Price paise={s.prices[o]!} />
                {s.prices[o]! > 0 && <span className="hint"> a day</span>}
              </span>
            </li>
          ))}
        </ul>
      </Card>
      <NotYet title="More about the listeners">
        Where listeners are, their age, and how long they listen. Livil does not collect these yet.
      </NotYet>
    </>
  );
}

function SongStats({ song: s }: { song: SponsorSong }) {
  const { source } = useSponsor();
  const r = useLoad(`${source.demo}:${s.track_id}`, () => source.reactions(s.track_id));
  const count = (key: 'likes' | 'reposts') =>
    r.status === 'ready' ? r.data[key] : r.status === 'error' ? 'Did not load' : null;
  const sub = 'Since it was posted';
  return (
    <StatCards
      stats={[
        { label: 'Plays', value: s.plays, sub },
        { label: 'Likes', value: count('likes'), sub },
        { label: 'Comments', value: s.comments, sub },
        { label: 'Reposts', value: count('reposts'), sub },
      ]}
    />
  );
}

function RecentPlays({ song: s }: { song: SponsorSong }) {
  const { source } = useSponsor();
  const load = useLoad(`${source.demo}:${s.track_id}`, () => source.plays(s.track_id));
  const title = 'Plays in the last 30 days';
  if (load.status === 'ready' && !load.data) return null;
  if (load.status !== 'ready' || !load.data) {
    return (
      <Card title={title}>
        {load.status === 'error' ? <ErrorState what="the plays" onRetry={load.retry} /> : <LoadingRows rows={3} bare />}
      </Card>
    );
  }
  const { plays, listeners, days } = load.data;
  const note = 'The artist’s own plays are not counted here.';
  if (plays === 0) {
    return (
      <Card title={title}>
        <p className="hint">Nobody has played this song in the last 30 days. {note}</p>
      </Card>
    );
  }
  return (
    <PlaysPerDay title={title} days={days}>
      <p className="s-recent">
        <b>{plural(plays, 'play')}</b> by <b>{plural(listeners, 'person', 'people')}</b>
        <span className="hint">{note}</span>
      </p>
    </PlaysPerDay>
  );
}

function Player({ song: s }: { song: SponsorSong }) {
  const [broken, setBroken] = useState(false);
  const url = s.media_kind === 'video' ? s.video_url : (s.audio_url ?? s.video_url);
  const shared = {
    src: url ?? undefined,
    controls: true,
    preload: 'none',
    'aria-label': `Play ${s.title}`,
    onError: () => setBroken(true),
  } as const;
  const words = broken || !url ? <p className="hint">This song cannot be played here.</p> : null;
  if (s.media_kind === 'video' && !words) {
    return <video className="s-video" playsInline poster={s.cover_art_url ?? undefined} {...shared} />;
  }
  return (
    <div className="s-player">
      {s.cover_art_url ? (
        <img src={s.cover_art_url} alt="" />
      ) : (
        <span className="a-noimage" aria-hidden="true" />
      )}
      {words ?? <audio {...shared} />}
    </div>
  );
}
