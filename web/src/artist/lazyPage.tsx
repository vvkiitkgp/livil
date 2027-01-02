import { lazy, type ComponentType } from 'react';
import { ErrorState } from '../dash/parts';

/**
 * A page in its own file. File names change with every deploy, so a tab that was open before one
 * asks for a file that is gone. That must cost a reload, not the whole screen.
 */
export const lazyPage = <P extends object>(load: () => Promise<ComponentType<P>>) =>
  lazy(() => load().then(asDefault, () => asDefault<P>(Reload)));

const asDefault = <P extends object>(page: ComponentType<P>) => ({ default: page });

const Reload = () => <ErrorState what="this page" onRetry={() => window.location.reload()} />;
