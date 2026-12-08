import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

const queryText = () => document.querySelector('pre')?.textContent ?? '';

describe('App (local preview, no Contentful SDK)', () => {
  it('generates a collection query for the first sample content type', async () => {
    render(<App />);

    await waitFor(() => expect(queryText()).toContain('query GetBlogPostCollection {'));
    expect(queryText()).toContain('blogPostCollection(limit: 10)');
  });

  it('switches to a single-entry query', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Single by ID' }));

    await waitFor(() => expect(queryText()).toContain('query GetBlogPostById($id: String!)'));
  });

  it('applies the root collection limit', async () => {
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Root limit'), { target: { value: '50' } });

    await waitFor(() => expect(queryText()).toContain('blogPostCollection(limit: 50)'));
  });
});
