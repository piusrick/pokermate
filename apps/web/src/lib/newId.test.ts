import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from './newId';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives a random version 4 id', () => {
    const a = newId();
    expect(a).toMatch(V4);
    expect(newId()).not.toBe(a);
  });

  it('still works on a plain http address, where crypto.randomUUID is missing', () => {
    // Phones opening the dev server by its network address (http://192.168.x.x) are not a
    // secure context: randomUUID is undefined there, but getRandomValues still works.
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });
    const ids = new Set(Array.from({ length: 50 }, () => newId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(V4);
  });
});
