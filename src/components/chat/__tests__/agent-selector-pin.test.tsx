/**
 * "Always use this agent" in the chat agent selector.
 *
 * The pin is the user's own, kept on the server (POST / DELETE
 * /users/me/pinned-agent, mode "default"), so the picker stays usable.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AgentSelector } from '../agent-selector';

const setPinnedAgent = jest.fn();
let pinnedAgent: { agent_id: string; mode: 'default' | 'locked' } | null = null;
let idToken: string | null = 'tok';

jest.mock('@/store/chat', () => ({
  useChatStore: (sel: (s: unknown) => unknown) => sel({ pinnedAgent, setPinnedAgent }),
}));
jest.mock('@/store/auth', () => ({
  useAuthStore: (sel: (s: unknown) => unknown) => sel({ idToken }),
}));
jest.mock('@/config/environment', () => ({ getApiUrl: (p: string) => `http://api${p}` }));
jest.mock('@/lib/mysticai', () => ({
  MYSTIC_AGENT: 'astrology_ai',
  applyMysticTheme: jest.fn(),
  revertMysticTheme: jest.fn(),
}));

const AGENTS = [
  { id: 'gita_ch2_discourse', name: 'Bhagvad Geeta Guru', description: '', is_dynamic: true, status: 'active' },
  { id: 'insurance', name: 'Insurance', description: '', is_dynamic: false },
];

const fetchMock = jest.fn();
beforeEach(() => {
  pinnedAgent = null;
  idToken = 'tok';
  setPinnedAgent.mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url.endsWith('/agents/available')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ agents: AGENTS }) });
    }
    const body = init?.body ? JSON.parse(init.body as string) : null;
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ pinnedAgent: body ? { agent_id: body.agent_id, mode: body.mode } : null }),
    });
  });
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
});

const open = async (value: string | null, onChange = jest.fn()) => {
  render(<AgentSelector value={value} onChange={onChange} />);
  fireEvent.click(await screen.findByRole('button', { name: /Smart Routing|Bhagvad|Insurance/ }));
  return onChange;
};

test('tapping the pin selects the agent and saves it as the default', async () => {
  const onChange = await open(null);
  fireEvent.click(screen.getByTestId('pin-agent-gita_ch2_discourse'));
  expect(onChange).toHaveBeenCalledWith('gita_ch2_discourse');
  await waitFor(() =>
    expect(setPinnedAgent).toHaveBeenCalledWith({ agent_id: 'gita_ch2_discourse', mode: 'default' }),
  );
  const [url, init] = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/users/me/pinned-agent'))!;
  expect(url).toBe('http://api/users/me/pinned-agent');
  expect(init.method).toBe('POST');
  expect(JSON.parse(init.body)).toEqual({ agent_id: 'gita_ch2_discourse', mode: 'default' });
  expect(init.headers.Authorization).toBe('Bearer tok');
});

test('a pinned agent says so, and Stop removes the pin', async () => {
  pinnedAgent = { agent_id: 'gita_ch2_discourse', mode: 'default' };
  await open('gita_ch2_discourse');
  expect(screen.getByTestId('agent-pill-pinned')).toBeInTheDocument();
  expect(screen.getByTestId('agent-pin-footer')).toHaveTextContent('Every new chat starts with Bhagvad Geeta Guru');
  expect(screen.getByTestId('pin-agent-gita_ch2_discourse')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByTestId('agent-unpin'));
  await waitFor(() => expect(setPinnedAgent).toHaveBeenCalledWith(null));
  const [, init] = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/users/me/pinned-agent'))!;
  expect(init.method).toBe('DELETE');
});

test('a failed save says so and changes nothing', async () => {
  await open(null);
  fetchMock.mockImplementationOnce(() => Promise.resolve({ ok: false, status: 500 }));
  fireEvent.click(screen.getByTestId('pin-agent-insurance'));
  await waitFor(() => expect(screen.getByTestId('agent-pin-footer')).toHaveTextContent('Could not save'));
  expect(setPinnedAgent).not.toHaveBeenCalled();
});

test('no pin control without a signed-in session', async () => {
  idToken = null;
  await open(null);
  expect(screen.queryByTestId('pin-agent-insurance')).toBeNull();
  expect(screen.queryByTestId('agent-pin-footer')).toBeNull();
});
