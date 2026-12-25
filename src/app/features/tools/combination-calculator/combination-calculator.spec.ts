import { validateParams } from './combination-calculator.logic';
import { packState, unpackState } from './combination-calculator.share';

describe('combination-calculator', () => {
  it('accepts normal input and rejects out-of-domain parameters', () => {
    expect(validateParams(1, 49, 8, 6, [], []).valid).toBeTrue();
    expect(validateParams(0, 9, 5, 2, [], []).valid).toBeTrue();
    for (const [min, max, n, k] of [
      [1, 99_999_999, 8, 6], [1, 5000, 8, 6], [-1, 9, 3, 2], [1.5, 9, 3, 2],
      [1, 49, NaN, 2], [9, 1, 3, 2], [1, 1000, 300, 2], [1, 49, 3, 4],
    ]) {
      expect(validateParams(min, max, n, k, [], []).valid).withContext(`${[min, max, n, k]}`).toBeFalse();
    }
  });

  it('round-trips share links and rejects damaged ones', () => {
    const state = { min: 0, max: 60, n: 8, k: 6, desired: [0, 60], excluded: [7] };
    expect(unpackState(packState(state))).toEqual(state);
    expect(unpackState('!!!')).toBeNull();
    expect(unpackState(packState({ ...state, max: 60_000 }))).toBeNull();
  });
});
