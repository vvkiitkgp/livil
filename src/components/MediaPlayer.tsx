import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View, StyleSheet, Image, Pressable, Text, Platform, ActivityIndicator, type StyleProp, type ViewStyle } from 'react-native';
import Video, { ViewType, type VideoRef, type OnProgressData, type OnLoadData } from 'react-native-video';
import { COLORS } from '../theme/colors';
import CoverFallback from './CoverFallback';
import { Icon } from './Icon';
import { usePlayback } from '../contexts/PlaybackContext';

export type MediaShape =
  | { kind: 'audio'; audioUrl: string; coverUrl: string | null }
  | { kind: 'video'; videoUrl: string };

export type MediaPlayerHandle = {
  /** Programmatic seek in seconds. Mirrors the native player's `seek`. */
  seek: (seconds: number) => void;
  /** Force-pause without dropping ownership of the playback lock. */
  pause: () => void;
};

export type MediaPlayerProps = {
  /** A stable id, typically the post id, that the global PlaybackContext uses to
   *  enforce single-player-at-a-time semantics. */
  postId: string;
  media: MediaShape;
  /** Parent overrides — used by PostCard to drive the play/pause button. */
  paused: boolean;
  onTogglePaused: () => void;
  /** Progress events for the seek bar. We throttle inside this component to ~4 Hz
   *  so the bar updates smoothly without ping-ponging React. */
  onProgress?: (positionSeconds: number) => void;
  onLoaded?: (durationSeconds: number) => void;
  /** The media's intrinsic width/height, once the player reports it. Surfaced so
   *  a parent can reason about how the frame will be cropped elsewhere (the
   *  repost screen previews the story crop with it). */
  onNaturalAspect?: (aspect: number) => void;
  /** The same, as pixels. */
  onNaturalSize?: (size: { width: number; height: number }) => void;
  onEnded?: () => void;
  /** Fired when the native surface has painted a frame (onReadyForDisplay). The
   *  story viewer uses this to hide its clip-start poster deterministically. */
  onReadyForDisplay?: () => void;
  /** Externally requested seek position in seconds; used after the user drags
   *  the SeekBar thumb. */
  seekTo?: number | null;
  /** Playback rate. 1.0 = normal, 2.0 = 2x forward, negative = reverse (iOS only). */
  rate?: number;
  /** Pause when scrolled off-screen — visibility is debounced inside MediaPlayer
   *  because FlatList viewability can flicker during playback / layout. */
  visible: boolean;
  /**
   * Home feeds often mis-report viewability while `Video` surfaces resize / Android
   * clips rows — set false there and rely on tab blur (`pauseAll`) instead.
   */
  pauseWhenOffScreen?: boolean;
  /**
   * Render as a MUTED, foreground-only video FRAME: produces NO audio, holds NO
   * background audio focus, and does NOT claim the PlaybackContext active slot.
   * Set this when the audio is being driven by the single `GlobalAudioPlayer`
   * engine and this surface only shows the picture — mirroring how
   * `FullScreenPlayer` slaves a muted frame to the engine.
   *
   * Default false so the standalone preview paths (Upload / Repost), which have
   * no post for GAP to play, keep their own audio unchanged.
   *
   * WHY IT EXISTS: mounting a second, audible `<Video>` alongside GAP violates
   * the single-engine invariant (ADR-0001) — it resurrects audio↔video desync
   * and the lock-screen notification "carousel". A muted frame cannot.
   */
  muted?: boolean;
  /**
   * Android video surface type. Default (undefined) keeps RNV's SurfaceView —
   * cheapest and right for static feed cards. Pass `ViewType.TEXTURE` when the
   * PARENT ANIMATES this player with transforms (translate/scale/rotate): a
   * SurfaceView is composited outside the view hierarchy and IGNORES transforms,
   * so the video pixels stay frozen in place while everything else moves (the
   * story viewer's drag-dismiss "hang"). TextureView follows transforms.
   */
  viewType?: ViewType;
  /** Override the container style — e.g. pass StyleSheet.absoluteFill for full-screen use. */
  style?: StyleProp<ViewStyle>;
  /**
   * Loop the media natively (react-native-video's `repeat`), e.g. the upload previews. When
   * set, `onEnded` does not fire — the player restarts on its own.
   */
  repeat?: boolean;
  /**
   * Draw the play glyph / loading / buffering / error overlays (default). Off when the
   * player sits inside a scaled view (the upload's full-screen frame): the overlays would
   * scale with the video, so the parent draws its own, unscaled.
   */
  overlays?: boolean;
};

/**
 * Single component for both audio and video posts. For audio posts we render a
 * cover image stacked above a hidden `<Video audioOnly />`. For video posts the
 * `<Video>` renders the surface itself.
 *
 * We coordinate with PlaybackContext so only one player ever runs at a time —
 * when this player starts, others see `activePostId` change and pause.
 */
// eslint-disable-next-line @typescript-eslint/no-shadow -- the inner name is the component's DevTools/stack name
const MediaPlayer = forwardRef<MediaPlayerHandle, MediaPlayerProps>(function MediaPlayer(
  {
    postId,
    media,
    paused,
    rate = 1.0,
    onTogglePaused,
    onProgress,
    onLoaded,
    onNaturalAspect,
    onNaturalSize,
    onEnded,
    onReadyForDisplay,
    seekTo,
    visible,
    pauseWhenOffScreen = true,
    muted = false,
    viewType,
    repeat = false,
    overlays = true,
    style,
  },
  ref,
) {
  const playback = usePlayback();
  const videoRef = useRef<VideoRef>(null);
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [_readyForDisplay, setReadyForDisplay] = useState(false);
  // Natural aspect ratio of the video/cover — updated on first load.
  // Defaults to 1 (square) until the media reports its real dimensions.
  const [naturalAspect, setNaturalAspect] = useState(1);
  // FlatList viewability can flicker for a frame or two while media loads / layout
  // settles (especially with RefreshControl + large headers). Treat brief "hidden"
  // blips as still on-screen so playback isn't cut off after ~1s.
  const [visibilityGateOpen, setVisibilityGateOpen] = useState(true);
  const visibilityHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Track-throttled progress: we get ~4 callbacks per second from the player,
  // which is already a good cadence for the seek bar.
  const lastEmittedRef = useRef(0);

  useEffect(() => {
    if (!pauseWhenOffScreen) {
      if (visibilityHideTimerRef.current != null) {
        clearTimeout(visibilityHideTimerRef.current);
        visibilityHideTimerRef.current = null;
      }
      setVisibilityGateOpen(true);
      return;
    }

    if (visible) {
      if (visibilityHideTimerRef.current != null) {
        clearTimeout(visibilityHideTimerRef.current);
        visibilityHideTimerRef.current = null;
      }
      setVisibilityGateOpen(true);
      return;
    }

    visibilityHideTimerRef.current = setTimeout(() => {
      visibilityHideTimerRef.current = null;
      setVisibilityGateOpen(false);
    }, 480);

    return () => {
      if (visibilityHideTimerRef.current != null) {
        clearTimeout(visibilityHideTimerRef.current);
        visibilityHideTimerRef.current = null;
      }
    };
  }, [visible, pauseWhenOffScreen]);

  useImperativeHandle(
    ref,
    () => ({
      seek: (seconds: number) => {
        videoRef.current?.seek(Math.max(0, seconds));
      },
      pause: () => {
        // Just forward to the parent via the toggle? No — we want a hard pause.
        // The parent owns `paused` so we ask it to flip via reportPaused below.
        playback.reportPaused(postId);
      },
    }),
    [playback, postId],
  );

  // When another card snatches the active slot, the parent's `paused` should
  // already flip; off-screen handling uses `visibilityGateOpen` (debounced).
  const effectivePaused = paused || (pauseWhenOffScreen && !visibilityGateOpen);

  // If we just transitioned from paused to playing, claim the active slot.
  // A MUTED frame owns no audio, so it must NOT touch the active slot — GAP is
  // the engine and owns it. Claiming/releasing it here would fight GAP (its
  // reportPaused stops the queue).
  useEffect(() => {
    if (muted) { return; }
    if (!effectivePaused) {
      playback.requestPlay(postId);
    } else if (playback.isActive(postId)) {
      playback.reportPaused(postId);
    }
    // We intentionally exclude `playback` from deps — its methods are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectivePaused, postId, muted]);

  // Apply an external seek (from SeekBar drag-end).
  useEffect(() => {
    if (seekTo == null) {return;}
    videoRef.current?.seek(Math.max(0, seekTo));
  }, [seekTo]);

  const handleLoad = useCallback(
    (data: OnLoadData) => {
      setLoaded(true);
      setErrored(false);
      onLoaded?.(data.duration ?? 0);
      // Capture the media's natural aspect ratio so the container resizes to fit.
      const ns = (data as any).naturalSize;
      if (ns && ns.width > 0 && ns.height > 0) {
        setNaturalAspect(ns.width / ns.height);
        onNaturalAspect?.(ns.width / ns.height);
        onNaturalSize?.({ width: ns.width, height: ns.height });
      }
    },
    [onLoaded, onNaturalAspect, onNaturalSize],
  );

  const handleProgress = useCallback(
    (data: OnProgressData) => {
      const now = Date.now();
      if (now - lastEmittedRef.current < 200) {return;}
      lastEmittedRef.current = now;
      onProgress?.(data.currentTime ?? 0);
    },
    [onProgress],
  );

  const handleEnd = useCallback(() => {
    onEnded?.();
    // A muted frame owns no playback slot — don't report a pause that would stop
    // GAP's queue. The caller (e.g. StoryViewer) governs advance itself.
    if (!muted) { playback.reportPaused(postId); }
  }, [onEnded, playback, postId, muted]);

  const handleError = useCallback(() => {
    setErrored(true);
    if (!muted) { playback.reportPaused(postId); }
  }, [playback, postId, muted]);

  // Debounce buffering state to avoid overlay flashing on brief ExoPlayer rebuffer events.
  const bufferTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleBuffer = useCallback((e: { isBuffering: boolean }) => {
    if (bufferTimerRef.current) { clearTimeout(bufferTimerRef.current); bufferTimerRef.current = null; }
    if (e.isBuffering) {
      // Only show buffering overlay after 300ms of continuous buffering
      bufferTimerRef.current = setTimeout(() => { setBuffering(true); }, 300);
    } else {
      setBuffering(false);
    }
  }, []);

  const handleReadyForDisplay = useCallback(() => {
    setReadyForDisplay(true);
    // Surface the native "first frame painted" signal to the parent — the story
    // viewer uses it to drop its poster deterministically instead of on a timer.
    onReadyForDisplay?.();
  }, [onReadyForDisplay]);

  const source = useMemo(() => {
    if (media.kind === 'audio') {return { uri: media.audioUrl };}
    return { uri: media.videoUrl };
  }, [media]);

  return (
    <Pressable
      style={[styles.container, { aspectRatio: naturalAspect }, style]}
      onPress={onTogglePaused}
      accessibilityRole="button"
      accessibilityLabel={effectivePaused ? 'Play' : 'Pause'}
    >
      {/* The Video element always fills the container so the native surface
          (ExoPlayer on Android, AVPlayer on iOS) has real layout — earlier
          versions of this used a 1×1 invisible surface for audio posts and
          ExoPlayer never reached ready state, so onLoad never fired. */}
      <Video
        ref={videoRef}
        source={source}
        paused={effectivePaused}
        rate={effectivePaused ? 0 : rate}
        {...(Platform.OS === 'android'
          ? {
              // A muted frame must never grab audio focus — it carries no sound
              // and GAP owns the session. Otherwise release focus while paused.
              disableFocus: muted || effectivePaused,
            }
          : {})}
        style={styles.video}
        resizeMode="cover"
        onLoad={handleLoad}
        onProgress={handleProgress}
        onEnd={handleEnd}
        onError={handleError}
        onBuffer={handleBuffer}
        onReadyForDisplay={handleReadyForDisplay}
        progressUpdateInterval={250}
        // A muted frame is foreground-only picture — it must not play in the
        // background (GAP is the sole background-audio + MediaSession owner).
        playInBackground={!muted && media.kind === 'audio'}
        playWhenInactive={!muted && media.kind === 'audio'}
        ignoreSilentSwitch="ignore"
        muted={muted}
        volume={muted ? 0 : 1.0}
        {...(viewType !== undefined ? { viewType } : {})}
        repeat={repeat}
      />

      {/* For audio posts we layer the cover (or fallback art) on top of the
          Video so the user sees the artwork instead of a black surface.
          The cover layer is its own Pressable that calls the same toggle —
          relying on pointerEvents="none" to bubble taps through to the
          outer Pressable is unreliable on Android Fabric. */}
      {media.kind === 'audio' && media.coverUrl ? (
        <Pressable
          style={styles.cover}
          onPress={onTogglePaused}
          accessibilityRole="button"
          accessibilityLabel={effectivePaused ? 'Play' : 'Pause'}
        >
          <Image
            source={{ uri: media.coverUrl }}
            style={styles.coverImg}
            resizeMode="cover"
          />
        </Pressable>
      ) : null}

      {media.kind === 'audio' && !media.coverUrl ? (
        <Pressable
          style={styles.fallbackArt}
          onPress={onTogglePaused}
          accessibilityRole="button"
          accessibilityLabel={effectivePaused ? 'Play' : 'Pause'}
        >
          <CoverFallback />
        </Pressable>
      ) : null}

      {/* Transparent touch overlay for video — the native ExoPlayer/AVPlayer surface
          can swallow taps before the React Pressable wrapper receives them on Android.
          This view sits above the Video surface and reliably captures all taps. */}
      {media.kind === 'video' && (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onTogglePaused}
          accessibilityRole="button"
          accessibilityLabel={effectivePaused ? 'Play' : 'Pause'}
        />
      )}

      {/* Center play-glyph overlay shown when paused or before first play. */}
      {overlays && effectivePaused ? (
        <View pointerEvents="none" style={styles.playGlyphWrap}>
          <View style={styles.playGlyph}>
            <View style={styles.playIconNudge}>
              <Icon name="play" size={24} color={COLORS.white} />
            </View>
          </View>
        </View>
      ) : null}

      {overlays && errored ? (
        <View style={styles.errorOverlay} pointerEvents="none">
          <Text style={styles.errorText}>Couldn't load this media</Text>
        </View>
      ) : null}

      {overlays && !loaded && !errored ? (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="small" color={COLORS.purpleLight} />
        </View>
      ) : null}

      {/* Mid-stream rebuffer indicator — only after initial load, during playback */}
      {overlays && loaded && buffering && !effectivePaused ? (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="small" color={COLORS.purpleLight} />
        </View>
      ) : null}
    </Pressable>
  );
});

export default MediaPlayer;

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: '#000',
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
  },
  cover: {
    ...StyleSheet.absoluteFill,
  },
  coverImg: {
    width: '100%',
    height: '100%',
  },
  video: {
    ...StyleSheet.absoluteFill,
  },
  fallbackArt: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.card,
    overflow: 'hidden',
  },
  playGlyphWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playGlyph: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  playGlyphText: {
    color: COLORS.white,
    fontSize: 24,
    marginLeft: 4,
  },
  // Optical centring: a play triangle reads off-centre when centred by its box.
  playIconNudge: {
    marginLeft: 4,
  },
  errorOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  errorText: {
    color: COLORS.error,
    fontSize: 13,
    fontWeight: '600',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
