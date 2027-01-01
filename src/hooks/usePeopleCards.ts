import { useCallback, useMemo, useState } from 'react';
import { useRelationships } from '../contexts/RelationshipContext';
import { dismissSuggestion, type DiscoverPeople } from '../services/searchDiscover';
import { buildPeopleCards, type PeopleCard } from '../utils/peopleRow';

const NONE: PeopleCard[] = [];

/** Everything PeopleYouMayKnowRow draws. Same object until something in it changes. */
export type PeopleRow = {
  cards: PeopleCard[];
  /** Whose Friend or Star sheet is open. */
  choosing: string | null;
  setChoosing: (userId: string | null) => void;
  dismiss: (userId: string) => void;
};

/**
 * The "People you may know" cards for suggestions the screen has fetched (`null` = none, or the
 * feature is off). Empty until relationships load: before that everyone reads as a stranger.
 */
export function usePeopleCards(source: DiscoverPeople | null): PeopleRow {
  const { ready, status } = useRelationships();
  // Kept for the visit, so a dismissal whose write failed does not come back on a reload.
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [choosing, setChoosing] = useState<string | null>(null);

  const cards = useMemo(() => {
    if (!source || !ready) { return NONE; }
    const built = buildPeopleCards(source, status, dismissed, choosing);
    return built.length > 0 ? built : NONE;
  }, [source, ready, status, dismissed, choosing]);

  const dismiss = useCallback((userId: string) => {
    setDismissed(prev => new Set(prev).add(userId));
    void dismissSuggestion(userId);
  }, []);

  return useMemo(() => ({ cards, choosing, setChoosing, dismiss }), [cards, choosing, dismiss]);
}
