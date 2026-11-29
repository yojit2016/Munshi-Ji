import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Index } from '@/routes/index';
import { STORAGE_KEY, type Ledger } from '@/lib/ledger';

class MockUtterance {
  constructor(public text: string) {}
  lang = ''; rate = 1; volume = 1; voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
}

let speak: ReturnType<typeof vi.fn>;
function lastUtterance(): MockUtterance {
  const utterance: MockUtterance | undefined = speak.mock.calls.at(-1)?.[0];
  if (!utterance) throw new Error('No spoken reply');
  return utterance;
}
function advance(milliseconds: number) { act(() => vi.advanceTimersByTime(milliseconds)); }
function command(text: string) {
  fireEvent.change(screen.getByLabelText('Type your command'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send command' }));
  advance(220);
}

beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear();
  speak = vi.fn();
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
  vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn(), resume: vi.fn(), getVoices: () => [] });
  render(<Index />);
  fireEvent.click(screen.getByRole('button', { name: 'Toggle keyboard' }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('Munshi ji counter edge flows', () => {
  it('asks for screen confirmation after exactly six silent seconds', () => {
    command('Mehta ji ne 450 ka saman liya, kal denge');
    expect(lastUtterance().text).toContain('₹450');
    act(() => lastUtterance().onend?.());
    advance(5999);
    expect(lastUtterance().text).not.toBe('Jawaab nahi mila, screen par confirm kar dijiye.');
    advance(1);
    expect(lastUtterance().text).toBe('Jawaab nahi mila, screen par confirm kar dijiye.');
    expect(screen.getByRole('button', { name: /Confirm/ })).toBeVisible();
  });
  it('updates a voice edit in place and re-asks with the amount and due date', () => {
    command('Mehta ji ne 450 ka saman liya, kal denge');
    command('Nahi, 500 tha');
    expect(lastUtterance().text).toBe('Theek hai, ₹500, kal tak. Sahi hai?');
    expect(screen.getByText('₹500')).toBeVisible();
  });
  it('asks before adding Patel ji and saves the customer only after entry confirmation', () => {
    command('Patel ji ne 300 liya');
    expect(screen.getByRole('heading', { name: 'Add New Customer?' })).toBeVisible();
    let stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Ledger;
    expect(stored.customers.some(customer => customer.name === 'Patel ji')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('₹300')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Confirm/ }));
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Ledger;
    expect(stored.customers.some(customer => customer.name === 'Patel ji')).toBe(true);
  });
  it('keeps Mehta ji in context when the amount is missing', () => {
    command('Mehta ji ne saman liya');
    expect(lastUtterance().text).toBe('Mehta ji ka kitna rupaya likhun?');
    command('500');
    expect(screen.getByText('₹500')).toBeVisible();
  });
});
