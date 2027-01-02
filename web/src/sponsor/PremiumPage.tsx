import { Button } from '../components/Button';
import { Icon } from '../dash/Icon';
import { Card, Note, PageHead, StatusLabel } from '../dash/parts';
import { formatDay } from '../format';
import { useSponsor } from './data';

const SUPPORT = 'support@livil-music.com';

export function PremiumPage() {
  const { account, stage, startGuide } = useSponsor();
  const perks = (
    <Card title="What you get">
      <ul className="s-ticks">
        {[
          'Every song that is open for sponsors',
          'The plays and comments of each song',
          'Requests to artists, for any dates you choose',
          'The status and dates of every ad you book',
        ].map(text => (
          <li key={text}>
            <Icon name="check" />
            {text}
          </li>
        ))}
      </ul>
      <p className="hint">Ads are paid separately, at the price each artist sets.</p>
    </Card>
  );

  if (stage === 'active') {
    return (
      <>
        <PageHead title="Premium" sub="You need premium to find songs and book ads." />
        <div className="d-two">
          <Card
            title="Your plan"
            side={
              <StatusLabel tone="good" icon="check">
                Active
              </StatusLabel>
            }
          >
            {account.premium_until && <p>Premium is on until {formatDay(account.premium_until)}.</p>}
            <p className="hint">Livil switched it on for you. It does not renew by itself.</p>
          </Card>
          {perks}
        </div>
      </>
    );
  }

  const ended = stage === 'ended';
  return (
    <>
      <PageHead
        title={ended ? 'Premium' : 'Start premium to open your dashboard'}
        sub="Premium opens the songs, your wallet and your requests."
      />
      {ended && (
        <Note tone="warn" title="Your premium has ended">
          You can still see your requests, ad results and wallet. You need premium to find songs and
          send new requests.
        </Note>
      )}
      <Card title="Premium is not on sale yet">
        <p>
          There is no price and no way to pay for now. If you want to advertise, write to{' '}
          <a href={`mailto:${SUPPORT}`}>{SUPPORT}</a> and we can switch it on for you.
        </p>
      </Card>
      {perks}
      <div>
        <Button variant="ghost" onClick={startGuide}>
          <Icon name="help" size={16} />
          See the guide {ended ? '' : 'again'}
        </Button>
      </div>
    </>
  );
}
