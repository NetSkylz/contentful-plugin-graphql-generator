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

  it('accepts any collection limit typed in the number field', async () => {
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Nested collections limit'), { target: { value: '37' } });

    await waitFor(() => expect(queryText()).toContain('Collection(limit: 37)'));
  });

  it('shows the Rich Text link limits read from the content model', async () => {
    render(<App />);

    const table = await screen.findByRole('table', { name: 'Rich Text link limits' });
    expect(table.textContent).toContain('Blog Post › Body');
    expect(table.textContent).toContain('No limit');
    expect(table.textContent).toContain('1000');
  });
});
