import { isLandscape, landscapeRestOffset, restOffsetAtScale } from '../videoFrame';

const SCREEN = { screenW: 390, screenH: 844, top: 99, bottom: 420 };
const middleOf = (rest: number) => 844 / 2 + rest;

describe('isLandscape', () => {
  it('is only a video wider than it is tall', () => {
    expect(isLandscape(16 / 9)).toBe(true);
    expect(isLandscape(1)).toBe(false);
    expect(isLandscape(9 / 16)).toBe(false);
  });
});

describe('landscapeRestOffset', () => {
  it('rests a 16:9 video a third of the way down, between the header and the song name', () => {
    const middle = middleOf(landscapeRestOffset({ aspect: 16 / 9, ...SCREEN }));
    const half = 390 / (16 / 9) / 2;
    expect(middle).toBeCloseTo(844 / 3);
    expect(middle - half).toBeGreaterThan(SCREEN.top);
    expect(middle + half).toBeLessThan(SCREEN.bottom);
  });

  it('moves up when a longer title takes the room', () => {
    const middle = middleOf(landscapeRestOffset({ aspect: 16 / 9, ...SCREEN, bottom: 360 }));
    expect(middle + 390 / (16 / 9) / 2).toBeCloseTo(360);
  });

  it('keeps the song name clear even when the video does not fit under the header', () => {
    const aspect = 1.1;
    const middle = middleOf(landscapeRestOffset({ aspect, ...SCREEN }));
    expect(middle + 390 / aspect / 2).toBeCloseTo(SCREEN.bottom);
  });
});

describe('restOffsetAtScale', () => {
  it('slides to the middle as the video grows to fill the screen', () => {
    expect(restOffsetAtScale(-140, 1, 3.8)).toBe(-140);
    expect(restOffsetAtScale(-140, 2.4, 3.8)).toBeCloseTo(-70);
    expect(restOffsetAtScale(-140, 3.8, 3.8)).toBeCloseTo(0);
  });

  it('is nothing before the size is known', () => {
    expect(restOffsetAtScale(-140, 1, 1)).toBe(0);
  });
});
