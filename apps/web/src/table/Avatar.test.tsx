import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import avatars from '../../../../data/table/avatars.json';
import botNames from '../../../../data/table/bot-names.json';
import { Avatar } from './Avatar';
import { lookFor } from './avatarLooks';

describe('bot avatars', () => {
  it('every bot name has its own avatar in data/table/avatars.json', () => {
    for (const name of botNames.names) expect(Object.keys(avatars.avatars)).toContain(name);
    const looks = botNames.names.map((n) => JSON.stringify(lookFor(n)));
    // Looks vary across the table: no single look is used for more than a few names.
    const counts = new Map<string, number>();
    for (const l of looks) counts.set(l, (counts.get(l) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
  });

  it('draws a decorative portrait, with a plain default for an unknown name', () => {
    render(<Avatar name="Nobody" />);
    const svg = screen.getByTestId('avatar');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(lookFor('Nobody').hair).toBe('short');
  });
});
