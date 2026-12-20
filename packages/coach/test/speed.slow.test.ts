import { expect, it } from 'vitest';
import { advise } from '../src';
import { b, BB, BTN, c, CO, f, k, pack, r, rng, UTG, viewAfter } from './helpers';

it('coach answers in under 200 ms (four-way flop, the heaviest common spot)', () => {
  const view = viewAfter(
    BB,
    [r(750), f, c(750), c(750), f, c(450), k, b(1200), c(1200), c(1200)],
    { [BB]: 'AhKh' },
    'Qh7h2c',
  );
  const styles = { [UTG]: 'lag', [CO]: 'station', [BTN]: 'maniac' };
  const g = rng();
  advise({ view, styles, pack, rng: g }); // warm up
  const times: number[] = [];
  for (let i = 0; i < 15; i++) {
    const t = performance.now();
    advise({ view, styles, pack, rng: g });
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  const median = times[7]!;
  console.log(`coach advice median ${median.toFixed(1)} ms`);
  expect(median).toBeLessThan(200);
});
