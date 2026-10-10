import { Image } from 'expo-image';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { t } from '../../i18n/i18n';
import { colors } from '../../theme';

export type SwipeDirection = 'left' | 'right';

type Props = {
  uri: string;
  /** Point of the image (percentages) to keep visible when the card crops it, e.g. the face. */
  focus?: { left: string; top: string };
  width: number;
  height: number;
  onSwipe: (direction: SwipeDirection) => void;
};

const FLING_VELOCITY = 800;

/** One draggable photo card: fling right to keep, left to skip. */
export function SwipeCard({ uri, focus, width, height, onSwipe }: Props) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const threshold = width * 0.3;

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .onUpdate((e) => {
          x.set(e.translationX);
          y.set(e.translationY * 0.25);
        })
        .onEnd((e) => {
          const right = x.get() > threshold || e.velocityX > FLING_VELOCITY;
          const left = x.get() < -threshold || e.velocityX < -FLING_VELOCITY;
          if (right || left) {
            const direction: SwipeDirection = right ? 'right' : 'left';
            x.set(
              withTiming(right ? width * 1.5 : -width * 1.5, { duration: 180 }, (finished) => {
                // A cancelled animation (unmount, button tap during the fling) must not swipe again.
                if (finished) scheduleOnRN(onSwipe, direction);
              }),
            );
          } else {
            x.set(withSpring(0));
            y.set(withSpring(0));
          }
        }),
    [onSwipe, threshold, width, x, y],
  );

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: y.get() },
      { rotate: `${interpolate(x.get(), [-width, width], [-10, 10])}deg` },
    ],
  }));
  const keepStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.get(), [0, threshold], [0, 1], Extrapolation.CLAMP),
  }));
  const skipStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.get(), [-threshold, 0], [1, 0], Extrapolation.CLAMP),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.card, { width, height }, cardStyle]}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={focus} transition={120} />
        <Animated.View style={[styles.stamp, styles.keep, keepStyle]}>
          <Text style={[styles.stampText, { color: colors.keep }]}>{t('deck.hintRight')}</Text>
        </Animated.View>
        <Animated.View style={[styles.stamp, styles.skip, skipStyle]}>
          <Text style={[styles.stampText, { color: colors.skip }]}>{t('deck.hintLeft')}</Text>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

/** Static card shown under the active one. */
export function BackCard({ uri, focus, width, height }: Omit<Props, 'onSwipe'>) {
  return (
    <View style={[styles.card, styles.back, { width, height }]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={focus} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  back: { transform: [{ scale: 0.95 }], opacity: 0.7 },
  stamp: {
    position: 'absolute',
    top: 28,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.85)',
  },
  keep: { left: 20, borderColor: colors.keep, transform: [{ rotate: '-12deg' }] },
  skip: { right: 20, borderColor: colors.skip, transform: [{ rotate: '12deg' }] },
  stampText: { fontSize: 26, fontWeight: '800', letterSpacing: 1 },
});
