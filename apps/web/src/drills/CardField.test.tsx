import { afterEach, describe, expect, it } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { Card } from '@pokermate/shared';
import { CardField } from './CardField';
import { renderWithApp } from '../test-utils';

function Harness({ start = '', max = 2, used = [] as Card[] }) {
  const [text, setText] = useState(start);
  return (
    <>
      <CardField label="Your cards" value={text} onChange={setText} max={max} used={used} />
      <output data-testid="text">{text}</output>
    </>
  );
}

const text = () => screen.getByTestId('text').textContent;

describe('card field', () => {
  afterEach(cleanup);

  it('picks cards by tapping a suit and then ranks, instead of typing', () => {
    renderWithApp(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick Your cards' }));
    const picker = screen.getByRole('group', { name: 'Pick Your cards' });
    fireEvent.click(within(picker).getByRole('radio', { name: 'Hearts' }));
    fireEvent.click(within(picker).getByRole('button', { name: 'A♥' }));
    fireEvent.click(within(picker).getByRole('radio', { name: 'Diamonds' }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Q♦' }));
    expect(text()).toBe('Ah Qd');
    // Full: the other ranks are off until a card is taken away.
    expect(within(picker).getByRole('button', { name: 'K♦' })).toHaveProperty('disabled', true);
    fireEvent.click(within(picker).getByRole('button', { name: 'Q♦' }));
    expect(text()).toBe('Ah');
  });

  it('cards used in another field cannot be picked twice', () => {
    renderWithApp(<Harness used={['Ks']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick Your cards' }));
    const picker = screen.getByRole('group', { name: 'Pick Your cards' });
    expect(within(picker).getByRole('button', { name: 'K♠' })).toHaveProperty('disabled', true);
  });

  it('typing still works, and the picker shows typed cards as chosen', () => {
    renderWithApp(<Harness start="as kd" />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick Your cards' }));
    const picker = screen.getByRole('group', { name: 'Pick Your cards' });
    expect(within(picker).getByRole('button', { name: 'A♠' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.change(screen.getByLabelText('Your cards'), { target: { value: 'Qh' } });
    expect(text()).toBe('Qh');
  });
});
