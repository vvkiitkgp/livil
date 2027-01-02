import type { ReactNode } from 'react';
import { useDashTheme } from '../dash/theme';
import { Logo } from './Logo';

/** The light page around sign-in, password reset and choosing a username. */
export function AuthPage({
  title,
  sub,
  audience,
  children,
}: {
  title: string;
  sub?: ReactNode;
  /** Who this login is for. Left out where artists and sponsors share the page. */
  audience?: string;
  children: ReactNode;
}) {
  useDashTheme();
  return (
    <main className="d-auth">
      <div className="d-brand">
        <span className="d-brand__mark">
          <Logo size={26} />
        </span>
        <span>
          Livil
          {audience && <small>{audience}</small>}
        </span>
      </div>
      <header>
        <h1>{title}</h1>
        {sub && <p className="hint">{sub}</p>}
      </header>
      {children}
    </main>
  );
}
