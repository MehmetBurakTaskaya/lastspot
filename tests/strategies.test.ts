import { describe, expect, it } from 'vitest';
import { choose, typeFromDraw, type PureId } from '../src/sim';

/** Builds a lot from a picture: space 1 (the door) on the left, `x` taken, `.` free. */
function lot(picture: string): Int32Array {
  const occupied = new Int32Array(picture.length + 1);
  [...picture].forEach((c, i) => (occupied[i + 1] = c === 'x' ? 1 : 0));
  return occupied;
}

const pick = (strategy: PureId, picture: string, threshold = 3) =>
  choose(strategy, lot(picture), picture.length, threshold);

describe('the rules on hand-made lots', () => {
  it('sends everyone to the door when the lot is empty', () => {
    for (const s of ['meek', 'optimistic', 'prudent', 'threshold'] as const) {
      expect(pick(s, '........')).toEqual({ space: 1, backtrack: false });
    }
  });

  it('meek parks behind the outermost car and ignores gaps', () => {
    expect(pick('meek', 'x..x....')).toEqual({ space: 5, backtrack: false });
  });

  it('meek takes the first free space from the gate once the gate space is taken', () => {
    expect(pick('meek', '..x..x.x')).toEqual({ space: 7, backtrack: false });
  });

  it('optimistic backs out to the free space nearest the door', () => {
    expect(pick('optimistic', 'xx.x.x..')).toEqual({ space: 3, backtrack: true });
    expect(pick('optimistic', '.x.x.x..')).toEqual({ space: 1, backtrack: false });
    expect(pick('optimistic', 'xxxx....')).toEqual({ space: 5, backtrack: true });
  });

  it('prudent takes the door-side end of the first gap it meets', () => {
    expect(pick('prudent', 'x..x..x.')).toEqual({ space: 5, backtrack: false });
    expect(pick('prudent', '...x..x.')).toEqual({ space: 5, backtrack: false });
    expect(pick('prudent', '....x...')).toEqual({ space: 1, backtrack: false });
  });

  it('prudent loses the bet when the cars stand in one block', () => {
    expect(pick('prudent', 'xxxx....')).toEqual({ space: 5, backtrack: true });
  });

  it('threshold ignores free spaces outside the limit', () => {
    expect(pick('threshold', 'x.x..x..', 3)).toEqual({ space: 2, backtrack: false });
    expect(pick('threshold', 'xxx..x..', 3)).toEqual({ space: 4, backtrack: true });
    expect(pick('threshold', '..x..x..', 2)).toEqual({ space: 1, backtrack: false });
  });

  it('threshold with the whole lot inside the limit behaves like meek', () => {
    expect(pick('threshold', 'x..x....', 8)).toEqual(pick('meek', 'x..x....'));
  });

  it('reports a full lot as space 0', () => {
    for (const s of ['meek', 'optimistic', 'prudent', 'threshold'] as const) {
      expect(pick(s, 'xxxx').space).toBe(0);
    }
  });
});

describe('driver types in a mixed lot', () => {
  it('follow the shares', () => {
    const counts = { meek: 0, optimistic: 0, prudent: 0, threshold: 0 };
    for (let i = 0; i < 1000; i++) counts[typeFromDraw([1, 2, 1, 0], (i + 0.5) / 1000)]++;
    expect(counts).toEqual({ meek: 250, optimistic: 500, prudent: 250, threshold: 0 });
  });
});
