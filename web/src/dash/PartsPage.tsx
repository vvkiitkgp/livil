/**
 * Development only (`npm run dev` → /studio/_parts): the shared parts that no live page uses
 * yet, in every state, plus the status labels and notes. Not in the production build.
 */
import { useCallback, useState } from 'react';
import { rupees } from '../sponsorship/money';
import { AD_OPTIONS } from '../sponsorship/options';
import { AdOptionList, WalletStats } from '../sponsorship/parts';
import { REQUEST_STATUS } from '../sponsorship/status';
import { Calendar } from './Calendar';
import { today } from './calendarMonth';
import { NotificationBell, type NotificationItem } from './NotificationBell';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingRows,
  Note,
  PageHead,
  SelectField,
  StatusLabel,
} from './parts';

const ITEMS: NotificationItem[] = [
  { id: '1', icon: 'heart', title: 'Riya liked “Midnight Local”', when: '2 min ago', to: '/tracks', unread: true },
  { id: '2', icon: 'comment', tone: 'info', title: 'Arjun commented', text: 'On repeat all week', when: '1 h ago', to: '/tracks', unread: true },
  { id: '3', icon: 'user', tone: 'good', title: 'Meera is a new fan', when: 'Yesterday', to: '/profile', unread: false },
];

export function PartsPage() {
  const [month, setMonth] = useState(today().slice(0, 7));
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [items, setItems] = useState(ITEMS);
  const markRead = useCallback(() => setItems(all => all.map(i => ({ ...i, unread: false }))), []);
  const [choice, setChoice] = useState('a');

  return (
    <div className="d-page">
      <PageHead title="Shared parts" sub="Only in development.">
        <NotificationBell
          items={items}
          unread={items.filter(i => i.unread).length}
          status="ready"
          allTo="/_parts"
          onShow={markRead}
          onRetry={() => {}}
        />
      </PageHead>
      <div className="d-two">
        <Card title="Calendar">
          <Calendar
            month={month}
            onMonthChange={setMonth}
            minMonth={today().slice(0, 7)}
            selected={picked}
            onToggle={day =>
              setPicked(now => {
                const next = new Set(now);
                if (!next.delete(day)) next.add(day);
                return next;
              })
            }
            infoFor={day =>
              day < today()
                ? { disabled: true }
                : day.endsWith('5')
                  ? { disabled: true, note: 'Full' }
                  : day.endsWith('8')
                    ? { note: '1 left' }
                    : {}
            }
            legend="Striped days cannot be picked."
          />
        </Card>
        <div className="d-stack">
          <Card title="Labels">
            <div className="d-row">
              <StatusLabel>Draft</StatusLabel>
              <StatusLabel tone="wait" icon="clock">Waiting</StatusLabel>
              <StatusLabel tone="good" icon="check">Live</StatusLabel>
              <StatusLabel tone="bad" icon="close">Blocked</StatusLabel>
              <StatusLabel tone="info" icon="info">Checking</StatusLabel>
            </div>
          </Card>
          <Note title="Information">What happened, in one line.</Note>
          <Note tone="good" title="Saved" />
          <Note tone="warn" title="Needs attention">And what to do.</Note>
          <Note tone="bad" title="Failed">And how to fix it.</Note>
          <Card>
            <SelectField
              label="Select"
              value={choice}
              onChange={setChoice}
              options={[
                { value: 'a', label: 'First' },
                { value: 'b', label: 'Second' },
              ]}
            />
          </Card>
        </div>
      </div>
      <WalletStats
        label="Wallet balance"
        paise={1250000}
        sub="Money you can spend on ads"
        stats={[{ label: 'On hold', value: rupees(300000), sub: 'For dates still to come' }]}
      />
      <WalletStats label="Empty wallet" paise={0} />
      <Card title="Ad options and statuses">
        <div className="d-stack">
          <AdOptionList options={AD_OPTIONS} />
          <div className="d-row">
            {Object.values(REQUEST_STATUS).map(s => (
              <StatusLabel key={s.text} tone={s.tone} icon={s.icon}>
                {s.text}
              </StatusLabel>
            ))}
          </div>
        </div>
      </Card>
      <LoadingRows rows={3} />
      <Card>
        <EmptyState icon="music" title="Nothing here yet">What would fill it.</EmptyState>
      </Card>
      <ErrorState what="this example" onRetry={() => {}} />
    </div>
  );
}
