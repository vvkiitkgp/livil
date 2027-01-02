/** Small pieces the sponsor pages share. */
import type { ReactNode } from 'react';
import { useAdFile } from '../artist/parts';
import { Icon } from '../dash/Icon';
import { ButtonLink, Card, EmptyState, StatusLabel } from '../dash/parts';
import type { Status } from '../sponsorship/status';
import '../styles/artist.css';
import './sponsor.css';

/** The company's logo, or the first letter of its name. */
export function CompanyMark({ name, path }: { name: string; path: string | null }) {
  const { url } = useAdFile(path);
  return url ? (
    <img className="a-mark" src={url} alt="" />
  ) : (
    <span className="a-mark" aria-hidden="true">
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

/** A song's small cover in a list. */
export const CoverMark = ({ url }: { url: string | null }) =>
  url ? (
    <img className="a-mark" src={url} alt="" loading="lazy" />
  ) : (
    <span className="a-mark">
      <Icon name="music" />
    </span>
  );

export const Label = ({ status: s }: { status: Status }) => (
  <StatusLabel tone={s.tone} icon={s.icon}>
    {s.text}
  </StatusLabel>
);

/** For a list only some of whose rows are loaded, or an address that is out of date. */
export const Missing = ({ what, to }: { what: string; to: string }) => (
  <Card>
    <EmptyState icon="search" title={`This ${what} is not here`} action={<ButtonLink to={to}>Go back</ButtonLink>}>
      It may have been removed.
    </EmptyState>
  </Card>
);

/** Something the server has no numbers for yet. Never shown as a zero. */
export const NotYet = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card title={title} side={<StatusLabel>Not available yet</StatusLabel>}>
    <p className="hint">{children}</p>
  </Card>
);

export const songKind = (kind: 'audio' | 'video') => (kind === 'audio' ? 'Audio song' : 'Video song');
