import React, { useCallback } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../theme/colors';
import { useRelationships } from '../contexts/RelationshipContext';
import { useToast } from '../contexts/ToastContext';
import { friendlyErrorMessage } from '../utils/errorMessages';
import type { PeopleRow } from '../hooks/usePeopleCards';
import type { PeopleCard } from '../utils/peopleRow';
import AddUserSheet from './AddUserSheet';
import { Button } from './Button';
import { Icon } from './Icon';
import UsernameBadges from './UsernameBadges';

const AVATAR = 84;

type Props = {
  /** From usePeopleCards. The screen leaves the row out when it has no cards. */
  row: PeopleRow;
  onOpenProfile: (userId: string) => void;
  /** Left and right inset of the first and last card; the row itself runs edge to edge. */
  inset: number;
  /** Omitted where the screen draws its own section heading (Search). */
  title?: string;
};

const keyOf = (card: PeopleCard) => `${card.kind}:${card.id}`;

/** The sideways "People you may know" row, shared by the Home feed and Search. */
function PeopleYouMayKnowRow({ row, onOpenProfile, inset, title }: Props) {
  const { cards, choosing, setChoosing, dismiss } = row;
  const renderCard = useCallback(({ item }: { item: PeopleCard }) => {
    switch (item.kind) {
      case 'person':
        return <PersonCard card={item} onAdd={setChoosing} onDismiss={dismiss} onOpenProfile={onOpenProfile} />;
    }
  }, [setChoosing, dismiss, onOpenProfile]);

  if (cards.length === 0) { return null; }
  return (
    <View style={title ? styles.wrapWithTitle : null}>
      {title ? (
        <Text style={[styles.title, { paddingHorizontal: inset }]} accessibilityRole="header">{title}</Text>
      ) : null}
      <FlatList
        horizontal
        data={cards}
        keyExtractor={keyOf}
        renderItem={renderCard}
        showsHorizontalScrollIndicator={false}
        // In Search the keyboard may be up: the first tap must press the button.
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.cards, { paddingHorizontal: inset }]}
      />
      {/* Friend or Star, the same choice as "+ Friend" everywhere else. */}
      {choosing ? <AddUserSheet userId={choosing} visible onClose={() => setChoosing(null)} /> : null}
    </View>
  );
}

function PersonCard({ card, onAdd, onDismiss, onOpenProfile }: {
  card: PeopleCard;
  onAdd: (userId: string) => void;
  onDismiss: (userId: string) => void;
  onOpenProfile: (userId: string) => void;
}) {
  const { acceptFriendRequest } = useRelationships();
  const { showToast } = useToast();
  const { person, reason, status } = card;
  const name = person.displayName?.trim() || person.username;
  // They asked while this was on screen.
  const askedMe = status === 'pending_incoming';
  const action = askedMe ? 'Accept' : 'Add friend';

  const accept = async () => {
    try {
      await acceptFriendRequest(person.id);
    } catch (err) {
      // The context has already put the request, and so the card, back.
      showToast(friendlyErrorMessage(err, "Couldn't accept the request. Try again."), { kind: 'error' });
    }
  };

  // The card itself is not pressable: on iOS that would fold the button and the X into one
  // element for VoiceOver.
  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => onOpenProfile(person.id)}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${reason}`}
        style={({ pressed }) => [styles.person, pressed && styles.pressed]}
      >
        {person.avatarUrl ? (
          <Image source={{ uri: person.avatarUrl }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.initial}>{name.charAt(0).toUpperCase()}</Text>
          </View>
        )}
        <View style={styles.nameLine}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <UsernameBadges userId={person.id} size={14} />
        </View>
        <Text style={styles.reason} numberOfLines={1}>{reason}</Text>
      </Pressable>
      <Button
        label={action}
        size="sm"
        fullWidth
        onPress={() => { if (askedMe) { void accept(); } else { onAdd(person.id); } }}
        accessibilityLabel={`${action}, ${name}`}
      />
      <TouchableOpacity
        onPress={() => onDismiss(person.id)}
        hitSlop={8}
        style={styles.dismiss}
        accessibilityRole="button"
        accessibilityLabel={`Don't suggest ${name} again`}
      >
        <Icon name="close" size={14} color={COLORS.textSecondary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  // Matches the gap under a post card.
  wrapWithTitle: { marginBottom: 14 },
  title: { color: COLORS.white, fontSize: 16, fontWeight: '700', paddingTop: 6, paddingBottom: 12 },
  cards: { gap: 10 },
  card: {
    width: 156,
    padding: 12,
    paddingTop: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  person: { alignItems: 'center', paddingBottom: 12 },
  pressed: { opacity: 0.7 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, backgroundColor: COLORS.card },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border },
  initial: { color: COLORS.white, fontSize: 30, fontWeight: '800' },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10, maxWidth: '100%' },
  name: { color: COLORS.white, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  reason: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  dismiss: { position: 'absolute', top: 4, right: 4, padding: 6 },
});

export default React.memo(PeopleYouMayKnowRow);
