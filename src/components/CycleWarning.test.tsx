import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CycleWarning } from './CycleWarning';

const cycles = [
  ['Page', 'Page'],
  ['Page', 'Cta', 'Page'],
];

describe('CycleWarning', () => {
  it('folds the loops behind a toggle', () => {
    render(<CycleWarning message="Recursive references: 2 loops." cycles={cycles} />);

    expect(screen.queryByRole('list', { name: 'Reference loops' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 loops' }));

    expect(screen.getByRole('list', { name: 'Reference loops' })).toBeTruthy();
    expect(screen.getByText('Page → Cta → Page')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide loops' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('shows no toggle for a single loop', () => {
    render(<CycleWarning message="Recursive references: 1 loop (Page -> Page)." cycles={[['Page', 'Page']]} />);

    expect(screen.queryByRole('button')).toBeNull();
  });
});
