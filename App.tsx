import React, {useEffect} from 'react';
import {StatusBar, StyleSheet} from 'react-native';
import {NavigationContainer, DarkTheme} from '@react-navigation/native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {KeyboardProvider} from 'react-native-keyboard-controller';
import {startMapper, stopMapper} from 'react-native-reanimated';
import RootNavigator from './src/navigation/RootNavigator';
import {PlaybackProvider} from './src/contexts/PlaybackContext';
import {ToastProvider} from './src/contexts/ToastContext';
import {ProfileBadgesProvider} from './src/contexts/ProfileBadgesContext';
import OfflineBanner from './src/components/OfflineBanner';
import BackendBadge from './src/components/BackendBadge';
import {navigationRef, flushPendingNavigation, setCurrentRoute} from './src/navigation/navigationRef';
import {hideNativeSplash} from './src/native/splashScreen';
import {ErrorBoundary} from './src/components/ErrorBoundary';
import {noteScreen, reportRenderError} from './src/services/crashReporting';
import {startChatMediaHousekeeping} from './src/services/chatMedia';

const AppTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: '#0A0A0F',
  },
};

/**
 * Force-initialize Reanimated's mapper registry on the UI thread.
 *
 * keyboard-controller's KeyboardProvider registers Reanimated event handlers
 * immediately on mount. Those handlers call global.__mapperRun() after each
 * event. However, __mapperRun is only assigned when the first mapper is
 * started (via useAnimatedStyle, useDerivedValue, etc.). If no component
 * has used any Reanimated mapper by the time the first keyboard event fires,
 * __mapperRun is undefined → crash:
 *
 *   "undefined is not a function"
 *   at [UI]: handleEvent (react-native-reanimated/src/core.ts:94)
 *
 * This hook starts a no-op mapper on mount to ensure the registry exists
 * before any keyboard event can fire.
 */
function useInitReanimatedMappers() {
  useEffect(() => {
    const id = startMapper(() => {
      'worklet';
    });
    return () => stopMapper(id);
  }, []);
}

/** Crash-report breadcrumb: the focused (deepest) screen's name, e.g. "Home" — not "Main". */
function noteCrashScreen() {
  const name = navigationRef.getCurrentRoute()?.name;
  if (name) {
    noteScreen(name);
  }
}

export default function App(): React.JSX.Element {
  useInitReanimatedMappers();

  // Hand off from the native cold-start splash to our React splash. rAF waits
  // until after the first frame has been committed/painted, so dismissing the
  // native splash reveals the React SplashScreen underneath with no blank gap.
  useEffect(() => {
    const id = requestAnimationFrame(() => hideNativeSplash());
    return () => cancelAnimationFrame(id);
  }, []);

  // Disappearing chat photos (PROP-0011): delete any copy that expired while the app was closed or
  // asleep, now and on every return to the foreground.
  useEffect(() => {
    startChatMediaHousekeeping();
  }, []);

  return (
    <ErrorBoundary onError={reportRenderError}>
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <KeyboardProvider>
        <StatusBar barStyle="light-content" backgroundColor="#0A0A0F" />
        <PlaybackProvider>
          <NavigationContainer
            theme={AppTheme}
            ref={navigationRef}
            onReady={() => {
              flushPendingNavigation();
              noteCrashScreen();
            }}
            onStateChange={state => {
              const route = state?.routes?.[state.index ?? 0];
              if (route) {
                setCurrentRoute({ name: route.name, params: route.params as Record<string, unknown> | undefined });
              }
              noteCrashScreen();
            }}>
            <ToastProvider>
              {/* One cache for every screen: a user seen in the feed is already known by
                  the time their comment or their profile renders. */}
              <ProfileBadgesProvider>
                <RootNavigator />
              </ProfileBadgesProvider>
              {/* After the screens (so it draws over them), before the toast (so a toast
                  draws over it). */}
              <OfflineBanner />
            </ToastProvider>
            {__DEV__ && <BackendBadge />}
          </NavigationContainer>
        </PlaybackProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#0A0A0F'},
});
