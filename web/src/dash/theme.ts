import { useLayoutEffect } from 'react';

/**
 * Switches the page to the light dashboard look while the caller is mounted.
 *
 * The class goes on `<body>`, not on a wrapper, because modals portal there (ModalLayer): a
 * class on the shell would leave every dialog dark. Sign-in, password reset, username choice
 * and the LT1 page never mount a caller, so they keep the dark look from `styles.css`.
 *
 * A layout effect, so the first painted frame is already light.
 */
export function useDashTheme(): void {
  useLayoutEffect(() => {
    document.body.classList.add('dash');
    return () => document.body.classList.remove('dash');
  }, []);
}
