import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { useShell } from '../components/AppShell';
import { DataTable } from '../dash/DataTable';
import {
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  LoadingRows,
  Note,
  PageHead,
  SearchField,
  SelectField,
  SongCell,
  StatusLabel,
} from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import { fetchCreatorPosts } from '../data/creator';
import { errorCode, errorText } from '../sponsorship/errors';
import { rupees } from '../sponsorship/money';
import { optionName, optionsFor } from '../sponsorship/options';
import { AdOptionName, Price } from '../sponsorship/parts';
import type { AdOption } from '../sponsorship/types';
import { fetchArtistSongs, setPrice, type ArtistSong } from './api';
import { Dialog, songKind, SponsorMark } from './parts';
import { itemsIn, parseRupees, rupeeDigits, rupeesText, statusOf } from './rules';
import type { EarnState } from './useEarn';
import { datesOf, listWords } from './words';

type SongStatus = 'open' | 'none' | 'blocked';
const statusOfSong = (s: ArtistSong): SongStatus =>
  !s.can_earn ? 'blocked' : Object.keys(s.prices).length > 0 ? 'open' : 'none';

function SongLabel({ status }: { status: SongStatus }) {
  if (status === 'open')
    return (
      <StatusLabel tone="good" icon="check">
        Open
      </StatusLabel>
    );
  if (status === 'blocked')
    return (
      <StatusLabel tone="bad" icon="close">
        Cannot earn
      </StatusLabel>
    );
  return <StatusLabel>No price yet</StatusLabel>;
}

/** The most PostgREST returns at once, and far above any catalogue so far. */
const ALL = 1000;

/** Plays and the song's own page, by track. Nice to have: prices work without them. */
async function fetchPosts(userId: string) {
  const posts = await fetchCreatorPosts(userId, ALL).catch(() => null);
  if (!posts) return null;
  const byTrack = new Map<string, { plays: number; postId: string }>();
  for (const p of posts) {
    const seen = byTrack.get(p.trackId);
    byTrack.set(p.trackId, { postId: p.postId, plays: p.plays + (seen?.plays ?? 0) });
  }
  return byTrack;
}

function useSongs(userId: string) {
  return useLoad(userId, async () => {
    const [songs, posts] = await Promise.all([fetchArtistSongs(), fetchPosts(userId)]);
    return { songs, posts };
  });
}

const PriceCell = ({ paise }: { paise: number | undefined }) =>
  paise === undefined ? <span className="hint">No price</span> : <Price paise={paise} />;

export function SongsPage() {
  const { session } = useShell();
  const load = useSongs(session.user.id);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');

  const head = (
    <PageHead
      title="Songs and prices"
      sub="Set a price to open a song for sponsors. Songs without a price are not shown to them."
    />
  );
  if (load.status === 'loading')
    return (
      <>
        {head}
        <LoadingRows />
      </>
    );
  if (load.status === 'error')
    return (
      <>
        {head}
        <ErrorState what="your songs" onRetry={load.retry} />
      </>
    );

  const { songs, posts } = load.data;
  if (songs.length === 0)
    return (
      <>
        {head}
        <div data-tour="songs">
          <Card>
            <EmptyState
              icon="music"
              title="No songs yet"
              action={
                <ButtonLink to="/upload" variant="primary" icon="upload">
                  Upload a song
                </ButtonLink>
              }
            >
              Songs you upload to Livil show here, ready for a price.
            </EmptyState>
          </Card>
        </div>
      </>
    );

  const words = query.trim().toLowerCase();
  const rows = songs.filter(
    s =>
      (!words || s.title.toLowerCase().includes(words)) &&
      (!kind || s.media_kind === kind) &&
      (!status || statusOfSong(s) === status),
  );
  const first = (s: ArtistSong): AdOption => optionsFor(s.media_kind)[0]!;
  const priceColumn = (key: string, title: string, option: (s: ArtistSong) => AdOption) => ({
    key,
    title,
    numeric: true,
    sortValue: (s: ArtistSong) => s.prices[option(s)] ?? null,
    cell: (s: ArtistSong) =>
      s.can_earn ? <PriceCell paise={s.prices[option(s)]} /> : <span className="hint">—</span>,
  });

  return (
    <>
      {head}
      <FreeOnlyNote />
      <div data-tour="songs">
        <Card>
          <div className="a-filters">
            <SelectField
              label="Song type"
              value={kind}
              onChange={setKind}
              options={[
                { value: '', label: 'Any' },
                { value: 'audio', label: 'Audio songs' },
                { value: 'video', label: 'Video songs' },
              ]}
            />
            <SelectField
              label="Status"
              value={status}
              onChange={setStatus}
              options={[
                { value: '', label: 'Any' },
                { value: 'open', label: 'Open for sponsors' },
                { value: 'none', label: 'No price yet' },
                { value: 'blocked', label: 'Cannot earn' },
              ]}
            />
            <SearchField label="Search your songs" value={query} onChange={setQuery} />
          </div>
          {rows.length === 0 ? (
            <EmptyState
              icon="search"
              title="No songs match"
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setKind('');
                    setStatus('');
                  }}
                >
                  Clear filters
                </Button>
              }
            >
              Try another word or remove a filter.
            </EmptyState>
          ) : (
            <DataTable
              label="Songs and prices"
              rows={rows}
              rowKey={s => s.track_id}
              rowHref={s => `/earn/songs/${s.track_id}`}
              initialSort={posts ? { key: 'plays', ascending: false } : undefined}
              columns={[
                {
                  key: 'title',
                  title: 'Song',
                  sortValue: s => s.title.toLowerCase(),
                  cell: s => (
                    <SongCell
                      title={s.title}
                      coverUrl={s.cover_art_url}
                      to={`/earn/songs/${s.track_id}`}
                      sub={songKind(s.media_kind)}
                    />
                  ),
                },
                {
                  key: 'plays',
                  title: 'Plays',
                  numeric: true,
                  sortValue: s => posts?.get(s.track_id)?.plays ?? null,
                  cell: s => posts?.get(s.track_id)?.plays.toLocaleString() ?? '—',
                },
                priceColumn('first', 'Cover or pill', first),
                priceColumn('notification', 'Notification', () => 'notification'),
                priceColumn('preroll', 'Ad before the song', () => 'preroll'),
                {
                  key: 'status',
                  title: 'Status',
                  sortValue: s => statusOfSong(s),
                  cell: s => <SongLabel status={statusOfSong(s)} />,
                },
              ]}
            />
          )}
        </Card>
      </div>
      <p className="hint">
        Prices are for one day. Audio songs offer a rotating cover, and video songs offer a pill.
      </p>
    </>
  );
}

/** Goes away when Livil can take payments. */
const FreeOnlyNote = () => (
  <Note title="Only free ads can be booked for now">
    Livil cannot take payments yet. You can set any price, but sponsors can only book the ads you
    offer for ₹0.
  </Note>
);

const BACK = { to: '/earn/songs', label: 'Songs and prices' };

export function SongPage({ earn }: { earn: EarnState }) {
  const { session } = useShell();
  const { trackId } = useParams();
  const load = useSongs(session.user.id);
  if (load.status === 'loading')
    return (
      <>
        <PageHead title="Song" back={BACK} />
        <LoadingRows />
      </>
    );
  if (load.status === 'error')
    return (
      <>
        <PageHead title="Song" back={BACK} />
        <ErrorState what="this song" onRetry={load.retry} />
      </>
    );
  const song = load.data.songs.find(s => s.track_id === trackId);
  if (!song)
    return (
      <>
        <PageHead title="Song" back={BACK} />
        <Card>
          <EmptyState icon="search" title="This song is not here">
            It may have been unpublished.
          </EmptyState>
        </Card>
      </>
    );
  const post = load.data.posts?.get(song.track_id);
  return (
    <>
      <PageHead title={song.title} sub={songKind(song.media_kind)} back={BACK}>
        {post && <ButtonLink to={`/tracks/${post.postId}`}>Edit or unpublish</ButtonLink>}
      </PageHead>
      {song.can_earn ? (
        <Prices key={song.track_id} song={song} earn={earn} />
      ) : (
        <Card title="This song cannot take sponsors">
          {song.stopped_reason ? (
            <p>
              Livil stopped it from earning.
              <br />
              <b>Reason:</b> {song.stopped_reason}
            </p>
          ) : (
            <p>Livil took this song down, so it cannot earn.</p>
          )}
          <p className="hint">
            {song.stopped_reason && 'It stays on Livil and people can still play it. '}Money from dates that already passed is
            yours. Dates that had not passed were refunded to the sponsor.
          </p>
        </Card>
      )}
    </>
  );
}

const HELP: Record<AdOption, string> = {
  cover: 'Your cover turns to show the sponsor’s image on the back.',
  pill: 'A small “Sponsored by” label on the video.',
  notification: 'A message on the listener’s phone that names the sponsor.',
  preroll: 'The sponsor’s short audio ad plays before the song.',
};

type Draft = Partial<Record<AdOption, string>>;
const draftOf = (song: ArtistSong): Draft =>
  Object.fromEntries(optionsFor(song.media_kind).map(o => [o, rupeesText(song.prices[o])]));

function Prices({ song: loaded, earn }: { song: ArtistSong; earn: EarnState }) {
  const { profile } = useShell();
  const options = optionsFor(loaded.media_kind);
  /** What the server has: as loaded, then as saved here. */
  const [prices, setPrices] = useState(loaded.prices);
  const song = { ...loaded, prices };
  const [draft, setDraft] = useState<Draft>(() => draftOf(loaded));
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);

  const typed = (o: AdOption) => parseRupees(draft[o] ?? '');
  const changed = options.filter(o => typed(o) !== (prices[o] ?? null));
  const newlyFree = changed.filter(o => typed(o) === 0);
  const shown = options.filter(o => typed(o) !== null);

  async function save() {
    setSaving(true);
    setResult(null);
    const wasOpen = Object.keys(prices).length > 0;
    let now = prices;
    try {
      // One call per option, so what was saved before a failure stays saved and shows as such.
      for (const o of changed) {
        const paise = typed(o);
        await setPrice(song.track_id, o, paise, paise === 0);
        now = { ...now };
        if (paise === null) delete now[o];
        else now[o] = paise;
        setPrices(now);
      }
      const isOpen = Object.keys(now).length > 0;
      setResult({
        tone: 'good',
        text: !isOpen
          ? 'Saved. Sponsors no longer see this song.'
          : wasOpen
            ? 'Prices saved.'
            : 'Saved. Sponsors can see this song now.',
      });
    } catch (e) {
      setResult({ tone: 'bad', text:
          // The shared words point to a limit, which the server does not tell artists.
          errorCode(e) === 'bad_price'
            ? 'That price is too high. Try a lower one.'
            : errorText(e, 'artist'),
      });
    } finally {
      setSaving(false);
      setAsking(false);
    }
  }

  const sponsors = earn.requests.filter(r => r.track_id === song.track_id);
  const waiting = sponsors.filter(r => statusOf(r, earn.today) === 'waiting');
  const booked = sponsors.filter(r => itemsIn(r, earn.today, 'booked', 'today').length > 0);

  return (
    <div className="d-split">
      <div data-tour="prices">
        <Card title="Price for one day">
          <p className="hint">Leave a box empty if you do not want that ad on this song.</p>
          <form
            className="a-prices"
            onSubmit={e => {
              e.preventDefault();
              if (saving || changed.length === 0) return;
              if (newlyFree.length > 0) setAsking(true);
              else void save();
            }}
          >
            {options.map(o => {
              const paise = typed(o);
              return (
                <div className="a-price" key={o} data-on={paise !== null || undefined}>
                  <div className="a-price__text">
                    <label htmlFor={`price-${o}`}>
                      <AdOptionName option={o} />
                    </label>
                    <p className="hint">{HELP[o]}</p>
                  </div>
                  <div className="a-price__box">
                    <div className="a-rupees">
                      <span aria-hidden="true">₹</span>
                      <input
                        id={`price-${o}`}
                        className="field__input"
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="No price"
                        aria-describedby={`price-${o}-says`}
                        disabled={saving}
                        value={draft[o] ?? ''}
                        onChange={e => {
                          const digits = rupeeDigits(e.target.value).slice(0, 6);
                          setDraft(d => ({ ...d, [o]: digits === '' ? '' : String(Number(digits)) }));
                          setResult(null);
                        }}
                      />
                    </div>
                    <span className="hint" id={`price-${o}-says`}>
                      {paise === null ? (
                        'Not offered'
                      ) : paise === 0 ? (
                        <span className="sp-free">Free for sponsors</span>
                      ) : (
                        `${rupees(paise)} a day`
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
            {result && (
              <Note tone={result.tone} role={result.tone === 'bad' ? 'alert' : 'status'}>
                {result.text}
              </Note>
            )}
            <div className="d-row">
              <Button type="submit" busy={saving} disabled={changed.length === 0}>
                Save prices
              </Button>
              {changed.length > 0 && !saving && (
                <Button type="button" variant="ghost" onClick={() => setDraft(draftOf(song))}>
                  Undo changes
                </Button>
              )}
              {changed.length === 0 && shown.length === 0 && (
                <span className="hint">Type a price to open this song.</span>
              )}
            </div>
          </form>
          <p className="hint">
            New prices count for new requests. Requests you already have, and dates you accepted,
            keep their old price.
          </p>
        </Card>
      </div>

      <div className="d-stack">
        <Card title={changed.length > 0 ? 'What sponsors will see' : 'What sponsors see'}>
          {shown.length === 0 ? (
            <Note>Nothing. This song is not in their list, because it has no price.</Note>
          ) : (
            <div className="d-stack">
              <SongCell
                title={song.title}
                coverUrl={song.cover_art_url}
                sub={profile?.displayName || profile?.username}
              />
              <dl className="d-facts">
                {shown.map(o => (
                  <div key={o}>
                    <dt>
                      <AdOptionName option={o} />
                    </dt>
                    <dd>
                      <Price paise={typed(o)!} />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </Card>
        <Card title="Sponsors on this song">
          {waiting.length + booked.length === 0 ? (
            <p className="hint">None yet.</p>
          ) : (
            <ul className="a-list">
              {[...waiting, ...booked].map(r => (
                <li key={r.id}>
                  <SponsorMark request={r} />
                  <div>
                    <Link to={`/earn/requests/${r.id}`}>{r.company_name}</Link>
                    <span>
                      {waiting.includes(r)
                        ? 'Waiting for your answer'
                        : `Booked, ${datesOf(itemsIn(r, earn.today, 'booked', 'today'))}`}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {asking && (
        <Dialog
          title="Offer this for free?"
          busy={saving}
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button variant="secondary" disabled={saving} onClick={() => setAsking(false)}>
                Go back
              </Button>
              <Button busy={saving} onClick={() => void save()}>
                Yes, offer it free
              </Button>
            </>
          }
        >
          <p>
            Sponsors will pay you nothing for{' '}
            {listWords(newlyFree.map(o => optionName(o).toLowerCase()))} on “{song.title}”. It
            shows as <span className="sp-free">Free</span>.
          </p>
          <p className="hint">
            If you do not want this ad on your song, leave the box empty instead.
          </p>
        </Dialog>
      )}
    </div>
  );
}
