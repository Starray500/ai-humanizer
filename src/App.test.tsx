import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { KEYS } from './lib/storage';
import { fakeOllama } from './test/fakeOllama';

afterEach(() => vi.unstubAllGlobals());

describe('App', () => {
  it('humanizes a text, shows the checks and saves it in the history', async () => {
    const user = userEvent.setup();
    const fetchMock = fakeOllama({ write: (t) => t.replace('It is crucial that we leverage', 'We need to use') });
    render(<App />);

    await screen.findByText('Ready · gemma3:27b');
    await user.click(screen.getByRole('textbox', { name: 'Your text' }));
    await user.paste('It is crucial that we leverage the new tool. Sales rose 14% this quarter.');
    expect(screen.getByText((_, el) => el?.tagName === 'P' && /^2 robotic phrases found/.test(el.textContent ?? ''))).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /humanize/i }));

    const result = screen.getByRole('region', { name: 'Human version' });
    await within(result).findByText('We need to use the new tool. Sales rose 14% this quarter.');
    expect(screen.getByText('All numbers and links from your text are still there.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();

    // Saved in this browser.
    const saved = JSON.parse(localStorage.getItem(KEYS.history) ?? '[]') as { parts: { after: string }[] }[];
    expect(saved[0].parts[0].after).toBe('We need to use the new tool. Sales rose 14% this quarter.');
    expect(screen.getByRole('region', { name: 'History' })).toHaveTextContent('Report · Medium · 14 words');

    // The real request: a system prompt for the Report style, streamed.
    const chatCall = fetchMock.mock.calls.find(([u, init]) => String(u).endsWith('/api/chat') && JSON.parse(String(init?.body)).stream);
    expect(JSON.parse(String(chatCall?.[1]?.body)).messages[0].content).toMatch(/report or work document/);

    // The "Changes" view shows what was removed and added.
    await user.click(within(result).getByRole('button', { name: 'Changes' }));
    expect(result.querySelector('del')).toHaveTextContent(/It is crucial that we leverage/);
    expect(result.querySelector('ins')).toHaveTextContent(/We need to use/);
  });

  it('shows the setup steps when Ollama can’t be reached', async () => {
    fakeOllama({ down: true });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Let’s connect to Ollama' })).toBeInTheDocument();
    expect(screen.getByText('Can’t reach Ollama')).toBeInTheDocument();
  });

  it('asks for a model when Ollama has none', async () => {
    fakeOllama({ models: [] });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Download an AI model' })).toBeInTheDocument();
  });

  it('checks a task prompt in frozen mode without the AI, and shows the report', async () => {
    const user = userEvent.setup();
    const fetchMock = fakeOllama();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Task prompt/ }));
    expect(screen.getByRole('radio', { name: 'Frozen' })).toBeChecked();

    const box = screen.getByRole('textbox', { name: 'Statement file' });
    await user.click(box);
    await user.paste(
      'URL: https://github.com/o/r\nCommit: 1a2b3c4\nTitle: Keep metrics\nType: bugfix\n\nAccepted metrics will not be resent—ever.\n',
    );
    expect(screen.getByText('1 problem in your file')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Check' }));
    const result = screen.getByRole('region', { name: 'Result' });
    expect(await within(result).findByText(/Accepted metrics will not be resent, ever\./)).toBeInTheDocument();
    expect(within(result).getByText('Ready')).toBeInTheDocument();
    const report = screen.getByRole('region', { name: 'Report' });
    // The replaced character is listed, with its code point.
    expect(within(report).getAllByText('U+2014').length).toBeGreaterThan(0);
    // A check needs no AI: the only requests were the model list and the warm-up.
    expect(fetchMock.mock.calls.filter(([, init]) => init?.body && JSON.parse(String(init.body)).stream)).toHaveLength(0);
    // The tool and the file are remembered.
    expect(JSON.parse(localStorage.getItem(KEYS.settings) ?? '{}').tool).toBe('prompt');
  });

  it('loads an example text in one click', async () => {
    const user = userEvent.setup();
    fakeOllama();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Try an example' }));
    expect((screen.getByRole('textbox', { name: 'Your text' }) as HTMLTextAreaElement).value).toContain('Q3 Customer Support Review');
    await waitFor(() => expect(localStorage.getItem(KEYS.draft)).toContain('Q3 Customer Support Review'));
  });
});
