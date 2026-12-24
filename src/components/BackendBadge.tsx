import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BACKEND } from '../../lib/env';
import { COLORS } from '../theme/colors';

/**
 * Which backend this DEV build is talking to: amber LT1, red PROD (ADR-0038). App.tsx mounts
 * it only when `__DEV__`. On the left edge, clear of headers, tabs and the floating player,
 * and touch-through.
 */
export default function BackendBadge() {
  const live = BACKEND.name === 'prod';
  return (
    <View pointerEvents="none" style={[styles.badge, live && styles.live]}>
      <Text style={[styles.label, live && styles.liveLabel]}>{live ? 'PROD' : 'LT1'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    left: 0,
    top: '38%',
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    backgroundColor: COLORS.warning,
  },
  live: { backgroundColor: COLORS.error },
  label: { fontSize: 9, fontWeight: '800', color: COLORS.bg },
  liveLabel: { color: COLORS.white },
});
