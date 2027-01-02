import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { OptionDates, songKind } from '../artist/parts';
import { Button } from '../components/Button';
import { FlagWait } from '../dash/FlagWait';
import { Icon } from '../dash/Icon';
import {
  ButtonLink,
  Card,
  CheckField,
  EmptyState,
  ErrorState,
  LoadingRows,
  Note,
  PageHead,
  SongCell,
} from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import { useFeature } from '../data/featureFlags';
import { formatAgo } from '../format';
import { indiaToday } from '../sponsorship/days';
import { Price } from '../sponsorship/parts';
import { SafeLink } from '../artist/AdPreview';
import { AdToCheck } from './AdToCheck';
import { approveAd, fetchAdForReview, rejectAd, type AdForReview } from './api';
import { RejectDialog } from './RejectDialog';
import { firstDate, isOutOfDate, outcomeOf, reviewErrorText, totalOf } from './rules';
import './adReview.css';

const QUEUE = '/ops?tab=ads';
const BACK = { to: QUEUE, label: 'Sponsor ads' };

/** One ad: what the sponsor sent, and Livil's yes or no. Access is checked by the database. */
export function AdReviewPage() {
  const on = useFeature('sponsorships');
  const { requestId = '' } = useParams<{ requestId: string }>();
  // Keyed, so a tick or a half-written reason never carries over to the next ad.
  return <div className="d-page">{on ? <Review key={requestId} id={requestId} /> : <FlagWait />}</div>;
}

function Review({ id }: { id: string }) {
  const load = useLoad(id, () => fetchAdForReview(id));
  // Kept here so it survives the reload that follows a request that changed meanwhile.
  const [moved, setMoved] = useState<string | null>(null);

  if (load.status === 'loading') return <LoadingRows />;
  if (load.status === 'error') return <ErrorState what="this ad" onRetry={load.retry} />;
  if (!load.data) {
    return (
      <>
        <PageHead title="Sponsor ad" back={BACK} />
        <Card>
          <EmptyState icon="search" title="We could not find this ad">
            The link may be wrong, or this account may not be on the Livil team.
          </EmptyState>
        </Card>
      </>
    );
  }
  return (
    <Ad
      {...load.data}
      moved={moved}
      onMoved={text => {
        setMoved(text);
        load.retry();
      }}
    />
  );
}

function Ad({
  ad: loaded,
  queue,
  moved,
  onMoved,
}: {
  ad: AdForReview;
  queue: AdForReview[];
  moved: string | null;
  onMoved: (text: string) => void;
}) {
  const [ad, setAd] = useState(loaded);
  const next = queue.find(q => q.id !== ad.id);

  return (
    <>
      <PageHead
        back={BACK}
        title={ad.company_name}
        sub={`wants to advertise on “${ad.song_title}” by ${ad.artist_name}`}
      />
      {moved && (
        <Note tone="warn" role="status">
          {moved}
        </Note>
      )}
      <div className="d-split">
        <div className="d-stack">
          <AdToCheck ad={ad} />
          <Card title="Dates and price">
            <OptionDates items={ad.items} />
            <dl className="d-facts ar-total">
              <div>
                <dt>Total</dt>
                <dd>
                  <Price paise={totalOf(ad)} />
                </dd>
              </div>
            </dl>
            {ad.phase === 'in_review' && <DateNote ad={ad} />}
          </Card>
        </div>
        <div className="d-stack">
          <Decision ad={ad} next={next} onChange={setAd} onMoved={onMoved} />
          <About ad={ad} />
        </div>
      </div>
    </>
  );
}

function DateNote({ ad }: { ad: AdForReview }) {
  const first = firstDate(ad, indiaToday());
  if (first && !first.urgent) return null;
  return (
    <div className="a-gap">
      <Note tone="warn" icon="clock">
        {first
          ? `${first.text}. The artist still has to answer after you.`
          : 'Every date has passed, so this ad cannot run. The request closes by itself.'}
      </Note>
    </div>
  );
}

function Decision({
  ad,
  next,
  onChange,
  onMoved,
}: {
  ad: AdForReview;
  next: AdForReview | undefined;
  onChange: (ad: AdForReview) => void;
  onMoved: (text: string) => void;
}) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (answer: () => Promise<void>, after: Partial<AdForReview>) => {
    setBusy(true);
    setError(null);
    try {
      await answer();
      setAsking(false);
      onChange({ ...ad, ...after, reviewed_at: new Date().toISOString() });
    } catch (e) {
      if (isOutOfDate(e)) onMoved(reviewErrorText(e));
      else setError(reviewErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  const approve = () => {
    if (ad.preroll_path && !checked) {
      setError('Play the ad and tick the box before you approve.');
      return;
    }
    void send(() => approveAd(ad.id, checked), { phase: 'with_artist' });
  };
  const ask = () => {
    setError(null);
    setAsking(true);
  };

  const outcome = outcomeOf(ad);
  const approved = ad.phase === 'with_artist';
  return (
    <Card title="Your decision">
      <div className="ar-decide">
        {outcome ? (
          <>
            <Note tone={outcome.tone} icon={outcome.icon} title={outcome.title} role="status">
              {outcome.text}
              {ad.phase === 'rejected' && ad.reject_reason && (
                <p className="ar-reason">Reason: {ad.reject_reason}</p>
              )}
            </Note>
            <ButtonLink to={next ? `/ops/ad/${next.id}` : QUEUE} variant="primary">
              {next ? 'Check the next ad' : 'Back to the list'}
            </ButtonLink>
            {approved && (
              <>
                <Button variant="secondary" onClick={ask}>
                  Take it back and reject
                </Button>
                <p className="hint">You can take it back until the artist answers.</p>
              </>
            )}
          </>
        ) : (
          <>
            {ad.preroll_path && (
              <CheckField
                label={`I played the ${ad.song_kind === 'video' ? 'video' : 'sound'} to the end, and it is 10 seconds or less.`}
                checked={checked}
                onChange={on => {
                  setChecked(on);
                  setError(null);
                }}
              />
            )}
            {error && !asking && (
              <p className="ar-error" role="alert">
                <Icon name="warning" size={16} />
                <span>{error}</span>
              </p>
            )}
            <Button busy={busy && !asking} onClick={approve}>
              Approve and send to artist
            </Button>
            <Button variant="secondary" disabled={busy} onClick={ask}>
              Reject with a reason
            </Button>
          </>
        )}
      </div>
      {asking && (
        <RejectDialog
          company={ad.company_name}
          approved={approved}
          busy={busy}
          error={error}
          onClose={() => {
            setError(null);
            setAsking(false);
          }}
          onReject={reason =>
            void send(() => rejectAd(ad.id, reason), { phase: 'rejected', reject_reason: reason })
          }
        />
      )}
    </Card>
  );
}

function About({ ad }: { ad: AdForReview }) {
  const { contact } = ad;
  return (
    <Card title="About this request">
      <dl className="ar-facts">
        <div>
          <dt>Song</dt>
          <dd>
            <SongCell
              title={ad.song_title}
              coverUrl={ad.song_cover_url}
              to={ad.artist_id ? `/ops/user/${ad.artist_id}` : undefined}
              sub={
                <>
                  {songKind(ad.song_kind)} by{' '}
                  {ad.artist_id ? <Link to={`/ops/user/${ad.artist_id}`}>{ad.artist_name}</Link> : ad.artist_name}
                </>
              }
            />
          </dd>
        </div>
        <div>
          <dt>Company website</dt>
          <dd>{ad.company_site ? <SafeLink url={ad.company_site} /> : 'Not given'}</dd>
        </div>
        {contact && (
          <div>
            <dt>Contact</dt>
            {[contact.name, contact.email, contact.phone, contact.gst_number && `GST ${contact.gst_number}`]
              .filter(Boolean)
              .map(line => (
                <dd key={line}>{line}</dd>
              ))}
          </div>
        )}
        <div>
          <dt>Sent</dt>
          <dd>{formatAgo(ad.created_at)}</dd>
        </div>
      </dl>
    </Card>
  );
}
