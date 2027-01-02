import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog } from '../artist/parts';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { Calendar } from '../dash/Calendar';
import type { Day } from '../dash/calendarMonth';
import { Icon } from '../dash/Icon';
import { Card, ErrorState, LoadingRows, Note, PageHead } from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import { plural } from '../format';
import { dayText, daysText } from '../sponsorship/days';
import { errorCode, errorText } from '../sponsorship/errors';
import { priceText, rupees } from '../sponsorship/money';
import { AD_OPTIONS, optionName } from '../sponsorship/options';
import { AdOptionName, Price } from '../sponsorship/parts';
import type { AdOption } from '../sponsorship/types';
import { AdLook } from './AdLook';
import { AdMotion } from './AdMotion';
import { sendRequest, uploadAdFile, type NewRequest, type SongDates, type SponsorSong } from './api';
import { useSponsor } from './data';
import { DEMO_RANGE } from './demo';
import { FileField, useLocalUrl } from './FileField';
import { lengthProblem, mediaLength } from './files';
import { Missing } from './parts';
import { bookingLines, cleanLink, daysOf, isFree, isLink, LINK_HINT, pickDay, type Range } from './rules';
import { optionInfo, useSong } from './SongPages';

const MESSAGE_MAX = 100;

export function BookingPage() {
  const { source } = useSponsor();
  const { song, instead } = useSong();
  const dates = useLoad(`dates ${song?.track_id ?? ''}`, async () => (song ? source.dates(song.track_id) : null));
  // Kept while the dates load again, so nothing that was filled in is lost.
  const known = useRef<SongDates | null>(null);
  if (dates.status === 'ready' && dates.data) known.current = dates.data;

  if (!song) return instead;
  if (!known.current) {
    if (dates.status === 'error') return <ErrorState what="the free dates" onRetry={dates.retry} />;
    return <LoadingRows />;
  }
  if (Object.keys(known.current.prices).length === 0) return <Missing what="song" to="/sponsor/songs" />;
  return <Form key={song.track_id} song={song} dates={known.current} onStale={dates.retry} />;
}

/** After one of these, the prices or free dates on screen are old. */
const STALE = new Set(['price_changed', 'slot_taken', 'bad_date', 'option_not_offered', 'song_not_open']);

type Errors = Partial<Record<'options' | 'dates' | 'picture' | 'preroll' | 'message' | 'link', string>>;

function Form({ song, dates, onStale }: { song: SponsorSong; dates: SongDates; onStale: () => void }) {
  const { account, source, today, userId, reload } = useSponsor();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<AdOption[]>(source.demo ? ['cover', 'notification'] : []);
  const [range, setRange] = useState<Range | null>(source.demo ? DEMO_RANGE(today) : null);
  const [month, setMonth] = useState((range?.start ?? dates.first_date).slice(0, 7));
  const [picture, setPicture] = useState<File | null>(null);
  const [preroll, setPreroll] = useState<File | null>(null);
  const prerollMs = useRef<number | null>(null);
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The same details sent twice, such as after a lost connection, must stay one request.
  const sent = useRef<{ details: string; key: string } | null>(null);
  const form = useRef<HTMLDivElement>(null);
  const money = useLoad('balance', source.balance);
  const pictureUrl = useLocalUrl(picture);
  const prerollUrl = useLocalUrl(preroll);

  // An ad the artist took away while this page was open is no longer chosen.
  const options = AD_OPTIONS.filter(o => chosen.includes(o) && dates.prices[o] !== undefined);
  const all = bookingLines(dates, options, range);
  const lines = all.filter(l => l.days.length > 0);
  const total = lines.reduce((n, l) => n + l.total, 0);
  const skipped = all.filter(l => l.skipped.length > 0);
  const has = (o: AdOption) => options.includes(o);
  const needsPicture = has('cover') || has('pill');
  const needsLink = needsPicture || has('notification');
  const balance = money.status === 'ready' ? money.data.balance_paise : null;
  const paidOff = total > 0 && !account.paid_bookings;
  const short = total > 0 && !paidOff && balance !== null && balance < total ? total - balance : 0;

  function check(): Errors {
    const errors: Errors = {};
    if (options.length === 0) errors.options = 'Choose at least one ad.';
    if (!range) errors.dates = 'Choose at least one date.';
    else if (options.length > 0) {
      const empty = all.filter(l => l.days.length === 0);
      if (empty.length > 0) {
        errors.dates = `${empty.map(l => optionName(l.option)).join(' and ')} has no free date here. Choose other dates or remove that ad.`;
      }
    }
    if (needsPicture && !picture) errors.picture = 'Add a picture.';
    if (has('preroll') && !preroll) errors.preroll = 'Add your ad.';
    if (has('notification') && !message.trim()) errors.message = 'Write a short text.';
    if (needsLink && !isLink(cleanLink(link))) errors.link = LINK_HINT;
    return errors;
  }
  const errors = tried ? check() : {};
  const missing = Object.keys(errors).length > 0;

  function review() {
    setTried(true);
    setProblem(null);
    if (Object.keys(check()).length === 0) {
      setLink(cleanLink(link));
      setAsking(true);
      return;
    }
    // After the messages are on screen.
    requestAnimationFrame(() =>
      form.current?.querySelector('[data-error]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
    );
  }

  async function send() {
    setSending(true);
    setProblem(null);
    try {
      const details: NewRequest = {
        p_track_id: song.track_id,
        p_dates: Object.fromEntries(lines.map(l => [l.option, l.days])),
        p_expected_total_paise: total,
        p_link_url: needsLink ? cleanLink(link) : null,
        p_picture_path: needsPicture && picture ? await uploadAdFile(userId, picture) : null,
        p_preroll_path: has('preroll') && preroll ? await uploadAdFile(userId, preroll) : null,
        p_preroll_ms: has('preroll') ? prerollMs.current : null,
        p_message: has('notification') ? message.trim() : null,
      };
      const text = JSON.stringify(details);
      if (sent.current?.details !== text) sent.current = { details: text, key: crypto.randomUUID() };
      const id = await sendRequest(sent.current.key, details);
      await reload();
      navigate(`/sponsor/requests/${id}`, { replace: true });
    } catch (error) {
      setProblem(errorText(error, 'sponsor'));
      setAsking(false);
      setSending(false);
      if (STALE.has(errorCode(error) ?? '')) onStale();
    }
  }

  const info = (day: Day) => {
    if (day < dates.first_date || day > dates.last_date) return { disabled: true };
    const open = options.filter(o => isFree(dates, o, day));
    if (options.length === 0) return {};
    if (open.length === 0) return { disabled: true, note: 'Booked' };
    if (open.length < options.length) return { note: 'Part free' };
    return { note: priceText(open.reduce((n, o) => n + dates.prices[o]!, 0)) };
  };
  const picked = new Set(daysOf(range).filter(d => !info(d).disabled));

  return (
    <>
      <PageHead
        title="Book an ad"
        sub={`${song.title} by ${song.artist_name}`}
        back={{ to: `/sponsor/songs/${song.track_id}`, label: 'Back to the song' }}
      />
      <div className="d-split" ref={form}>
        <div className="d-stack">
          <Card title="1. Choose your ads">
            <p className="hint">Pick one or more. The artist sets each price.</p>
            <div className="s-picks" data-tour="options">
              {AD_OPTIONS.filter(o => dates.prices[o] !== undefined).map(o => (
                <label key={o} className="s-pick" data-on={has(o) || undefined}>
                  <input
                    type="checkbox"
                    checked={has(o)}
                    onChange={e => setChosen(e.target.checked ? [...options, o] : options.filter(x => x !== o))}
                  />
                  <AdMotion option={o} kind={song.media_kind} />
                  <span className="s-pick__text">
                    <b>{optionName(o)}</b>
                    <span className="hint">{optionInfo(o, song.media_kind)}</span>
                  </span>
                  <span className="s-pick__price">
                    <Price paise={dates.prices[o]!} />
                    {dates.prices[o]! > 0 && <small>a day</small>}
                  </span>
                </label>
              ))}
            </div>
            <Problem text={errors.options} />
          </Card>

          <Card title="2. Choose your dates">
            <p className="hint" role="status">
              {!range
                ? 'Click the first day of your ad.'
                : range.start === range.end
                  ? 'Now click the last day, or keep just this one day.'
                  : 'To change the dates, click a new start date.'}
            </p>
            <dl className="s-range">
              <div data-next={!range || undefined}>
                <dt>Start date</dt>
                <dd>{range ? dayText(range.start) : '--'}</dd>
              </div>
              <div data-next={(range && range.start === range.end) || undefined}>
                <dt>End date</dt>
                <dd>{range && range.end !== range.start ? dayText(range.end) : '--'}</dd>
              </div>
            </dl>
            <Calendar
              month={month}
              onMonthChange={setMonth}
              selected={picked}
              onToggle={day => setRange(r => pickDay(r, day))}
              infoFor={info}
              now={today}
              minMonth={dates.first_date.slice(0, 7)}
              maxMonth={dates.last_date.slice(0, 7)}
              legend="Striped dates cannot be booked."
            />
            {range && (
              <div className="s-dates">
                <b>{picked.size > 0 ? plural(picked.size, 'day') : 'No free days'}</b>
                <Button variant="ghost" onClick={() => setRange(null)}>
                  Clear dates
                </Button>
              </div>
            )}
            {skipped.length > 0 && (
              <Note>
                Some dates are already booked, so they are left out:{' '}
                {skipped.map(l => `${optionName(l.option)} on ${daysText(l.skipped)}`).join('; ')}.
              </Note>
            )}
            <Problem text={errors.dates} />
          </Card>

          <Card title="3. Add your ad">
            {options.length === 0 ? (
              <p className="hint">Choose an ad above, and what it needs shows here.</p>
            ) : (
              <div className="d-stack">
                {needsPicture && (
                  <FileField
                    label={has('cover') ? 'Image for the rotating cover' : 'Image for the pill'}
                    hint={has('cover') ? 'JPG or PNG. You can crop it to a square next.' : 'A small logo, JPG or PNG. You can crop it next.'}
                    use="picture"
                    round={!has('cover')}
                    file={picture}
                    onPick={setPicture}
                    error={errors.picture}
                  />
                )}
                {has('notification') && (
                  <TextField
                    label="Notification text"
                    placeholder="Get 20% off your next order. Tap to see more."
                    maxLength={MESSAGE_MAX}
                    value={message}
                    error={errors.message}
                    hint={`${message.length} of ${MESSAGE_MAX} letters used`}
                    onChange={e => setMessage(e.target.value)}
                  />
                )}
                {has('preroll') && (
                  <FileField
                    label={`10-second ${song.media_kind} ad`}
                    hint={
                      song.media_kind === 'audio'
                        ? 'Exactly 10 seconds, MP3 or M4A'
                        : 'Exactly 10 seconds, MP4. It must also work with sound only, for locked phones.'
                    }
                    use={song.media_kind}
                    file={preroll}
                    onPick={setPreroll}
                    error={errors.preroll}
                    check={async file => {
                      prerollMs.current = await mediaLength(file, song.media_kind);
                      return prerollMs.current === null
                        ? 'This file cannot be opened. Choose another one.'
                        : lengthProblem(prerollMs.current);
                    }}
                  />
                )}
                {needsLink && (
                  <TextField
                    label="Link that opens on a tap"
                    type="url"
                    inputMode="url"
                    placeholder="https://"
                    maxLength={300}
                    value={link}
                    error={errors.link}
                    onBlur={() => setLink(cleanLink(link))}
                    onChange={e => setLink(e.target.value)}
                  />
                )}
                {options.map(o => (
                  <div key={o}>
                    <h3 className="a-adname">
                      <AdOptionName option={o} />
                    </h3>
                    <AdLook
                      option={o}
                      song={{ title: song.title, artist: song.artist_name, coverUrl: song.cover_art_url, kind: song.media_kind }}
                      company={account.company_name}
                      picture={pictureUrl}
                      preroll={prerollUrl}
                      message={message}
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <aside className="d-card d-stack a-sticky s-summary" aria-label="Your booking">
          <h2>Your booking</h2>
          {lines.length === 0 ? (
            <p className="hint">Choose your ads and dates to see the total.</p>
          ) : (
            <dl className="d-facts">
              {lines.map(l => (
                <div key={l.option}>
                  <dt>
                    <AdOptionName option={l.option} />
                    <small>
                      {plural(l.days.length, 'day')} × {priceText(l.price)}
                    </small>
                  </dt>
                  <dd>
                    <Price paise={l.total} />
                  </dd>
                </div>
              ))}
              <div className="a-total">
                <dt>Total</dt>
                <dd>
                  <Price paise={total} />
                </dd>
              </div>
              {balance !== null && (
                <div>
                  <dt>In your wallet</dt>
                  <dd>{rupees(balance)}</dd>
                </div>
              )}
            </dl>
          )}
          {paidOff && !source.demo && (
            <Note tone="warn" title="Paid ads are not open yet">
              For now you can only book ads that are free.
            </Note>
          )}
          {short > 0 && (
            <Note tone="warn" title={`You need ${rupees(short)} more in your wallet`}>
              Adding money is not open yet.
            </Note>
          )}
          <div data-tour="send">
            <Button className="d-wide" onClick={review} disabled={paidOff || short > 0}>
              <Icon name="send" size={16} />
              Send request
            </Button>
          </div>
          {missing && <Problem text="Some things are missing. They are marked in red." />}
          {problem && <Note tone="bad" title={problem} role="alert" />}
          <ul className="a-rules">
            <li>
              {total > 0 || lines.length === 0
                ? 'Money goes on hold when you send the request. What is not accepted comes back to your wallet.'
                : 'This booking is free, so no money moves.'}
            </li>
            <li>You can cancel until the artist answers. Accepted dates cannot be cancelled.</li>
            <li>You pay for the date, not for the number of plays.</li>
            {dates.may_take_turns && (
              <li>This artist can take several sponsors on the same day. Your ad may take turns with others.</li>
            )}
          </ul>
        </aside>
      </div>

      {asking && (
        <Dialog
          title="Send this request?"
          busy={sending}
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setAsking(false)} disabled={sending}>
                Go back
              </Button>
              <Button onClick={() => void send()} busy={sending}>
                Send request
              </Button>
            </>
          }
        >
          <dl className="d-facts">
            <div>
              <dt>Song</dt>
              <dd>{song.title}</dd>
            </div>
            {lines.map(l => (
              <div key={l.option}>
                <dt>
                  <AdOptionName option={l.option} />
                </dt>
                <dd>{l.days.length === 1 ? dayText(l.days[0]!) : daysText(l.days)}</dd>
              </div>
            ))}
            <div className="a-total">
              <dt>Total</dt>
              <dd>
                <Price paise={total} />
              </dd>
            </div>
          </dl>
          <p className="hint">
            {total > 0 ? `${rupees(total)} moves from your wallet to on hold. ` : 'No money moves. '}
            Livil checks your ad first, then the artist answers. You cannot change the ad after
            sending.
          </p>
        </Dialog>
      )}
    </>
  );
}

const Problem = ({ text }: { text?: string }) =>
  text ? (
    <p className="field__help s-problem" data-error role="alert">
      {text}
    </p>
  ) : null;
