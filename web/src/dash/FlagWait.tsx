import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { LoadingRows } from './parts';

/**
 * For a page behind a switch. Which features are on is not known for a moment after a reload,
 * and may never be: then the page is left.
 */
export function FlagWait() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 4000);
    return () => clearTimeout(timer);
  }, []);
  return late ? <Navigate to="/" replace /> : <LoadingRows />;
}
