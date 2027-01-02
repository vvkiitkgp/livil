import { useState } from 'react';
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
import { useLoad } from '../dash/useLoad';
import { formatDuration } from '../format';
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
  const songs = useLoad('songs', source.songs);
  const [filter, setFilter] = useState<SongFilter>(NO_FILTER);
  const set = (key: keyof SongFilter) => (value: string) => setFilter(f => ({ ...f, [key]: value }));
  const list = songs.status === 'ready' ? filterSongs(songs.data, filter) : [];

  return (
    <>
      <PageHead
        title="Find songs"
        sub="Songs you can advertise on, most played first. Searching by city and by how fast a song is growing is not available yet."
      />
      {songs.status === 'loading' && <LoadingRows />}
      {songs.status === 'error' && <ErrorState what="the songs" onRetry={songs.retry} />}
      {songs.status === 'ready' && songs.data.length === 0 && (
        <Card>
          <EmptyState icon="music" title="No songs here yet">
            No artist has opened a song for sponsors yet. New ones show here as soon as they do.
          </EmptyState>
        </Card>
      )}
      {songs.status === 'ready' && songs.data.length > 0 && (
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
            {list.length === 0 ? (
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
          </Card>
          <p className="hint">
            Plays are counted since the song was posted. An artist’s own plays are included.
            {songs.data.length >= MAX_SONGS && ` Only the ${MAX_SONGS.toLocaleString()} most played songs are listed.`}
          </p>
        </>
      )}
    </>
  );
}

const BACK = { to: '/sponsor/songs', label: 'Find songs' };

/** One song out of the list: the server has no way to ask for a single one. */
export function useSong() {
  const { source } = useSponsor();
  const { trackId = '' } = useParams();
  const songs = useLoad('songs', source.songs);
  const song = songs.status === 'ready' ? songs.data.find(s => s.track_id === trackId) : undefined;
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
        <StatCards
          stats={[
            { label: 'Plays', value: s.plays, sub: 'Since it was posted' },
            { label: 'Comments', value: s.comments, sub: 'Since it was posted' },
          ]}
        />
      </div>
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
        Plays per day, where listeners are, their age, and how long they listen. Livil does not
        collect these for sponsors yet.
      </NotYet>
    </>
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
