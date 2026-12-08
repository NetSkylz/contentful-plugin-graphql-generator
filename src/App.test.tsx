import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App (local preview, no Contentful SDK)', () => {
  it('generates a query for the first sample content type', async () => {
    render(<App />);

    expect(await screen.findByText(/query GetBlogPostCollection/)).toBeInTheDocument();
  });

  it('switches to a single-entry query', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Single by ID' }));

    expect(await screen.findByText(/query GetBlogPostById\(\$id: String!\)/)).toBeInTheDocument();
  });
});
