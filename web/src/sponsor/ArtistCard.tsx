import { Avatar } from '../components/Avatar';
import { Card, ErrorState, LoadingRows, StatusLabel } from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import { dayText } from '../sponsorship/days';
import type { SongArtist, SponsorSong } from './api';
import { useSponsor } from './data';
import { indiaDay } from './rules';

/** Who made the song, as their profile in the app shows them. */
export function ArtistCard({ song }: { song: SponsorSong }) {
  const { source } = useSponsor();
  const artist = useLoad(`${source.demo}:${song.artist_id}`, () => source.artist(song.artist_id));
  if (artist.status === 'ready' && !artist.data) return null;
  return (
    <Card title="About the artist">
      {artist.status === 'loading' && <LoadingRows rows={2} bare />}
      {artist.status === 'error' && <ErrorState what="the artist" onRetry={artist.retry} />}
      {artist.status === 'ready' && artist.data && <About artist={artist.data} demo={source.demo} />}
    </Card>
  );
}

function About({ artist: a, demo }: { artist: SongArtist; demo: boolean }) {
  const who = (
    <>
      <Avatar url={a.photoUrl} name={a.name} size={72} />
      <span>
        <b>{a.name}</b>
        <span className="hint">@{a.username}</span>
      </span>
    </>
  );
  const facts: [string, number | null][] = [
    ['Fans', a.fans],
    ['Friends', a.friends],
    ['Songs posted', a.songs],
    ['Plays on all songs', a.plays],
  ];
  return (
    <>
      <div className="s-artist">
        {demo ? (
          <span className="s-artist__who">{who}</span>
        ) : (
          <a
            className="s-artist__who"
            href={`https://livil-music.com/@${encodeURIComponent(a.username)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {who}
          </a>
        )}
        {a.verified && (
          <StatusLabel tone="good" icon="check">
            {a.verifiedOn ? `Verified artist since ${dayText(a.verifiedOn)}` : 'Verified artist'}
          </StatusLabel>
        )}
      </div>
      {a.bio && <p className="s-artist__bio">{a.bio}</p>}
      <dl className="s-artist__facts">
        {facts.map(
          ([label, value]) =>
            value !== null && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value.toLocaleString()}</dd>
              </div>
            ),
        )}
        {a.joined && (
          <div>
            <dt>On Livil since</dt>
            <dd>{dayText(indiaDay(a.joined))}</dd>
          </div>
        )}
      </dl>
    </>
  );
}
