import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import AlertManageClient from '@/app/alerts/manage/manage-client'
import AlertVerifyPage from '@/app/alerts/verify/page'
import AlertVerifyClient from '@/app/alerts/verify/verify-client'
import { hashGuestToken } from '@/lib/alerts/guest-tokens'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'

const mockReplace = jest.fn()
let mockSearchParams = new URLSearchParams()

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => mockSearchParams,
}))
jest.mock('@/components/alerts/push-opt-in', () => ({
  PushOptIn: ({ guestToken }: { guestToken?: string }) => (
    <div data-testid="push-opt-in">Push opt-in for {guestToken}</div>
  ),
}))
jest.mock('@/components/page-wrapper', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
jest.mock('@/lib/supabase/service-role-client', () => ({
  createServiceRoleSupabaseClient: jest.fn(),
}))

type Row = Record<string, unknown>

function createGuestDb(initial: Partial<Row> = {}) {
  const state = {
    row: {
      id: 'guest-verify-1',
      email: 'reader@example.invalid',
      latitude: 39.74,
      longitude: -104.99,
      location_label: 'Denver, CO',
      enabled: true,
      verified_at: null,
      manage_token_hash: 'manage-hash-1',
      verify_token_hash: hashGuestToken('valid-verify-token-123456'),
      verify_token_expires_at: '2099-01-02T00:00:00.000Z',
      ...initial,
    } as Row,
    updates: 0,
  }

  function from() {
    const predicates: Array<(row: Row) => boolean> = []
    let payload: Row | null = null
    const query = {
      select: () => query,
      update: (value: Row) => {
        payload = value
        return query
      },
      eq: (key: string, value: unknown) => {
        predicates.push((row) => row[key] === value)
        return query
      },
      maybeSingle: async () => {
        const matches = predicates.every((predicate) => predicate(state.row))
        if (payload) {
          state.updates += 1
          if (matches) state.row = { ...state.row, ...payload }
          return { data: matches ? { ...state.row } : null, error: null }
        }
        return { data: matches ? { ...state.row } : null, error: null }
      },
    }
    return query
  }

  return { state, client: { from } as never }
}

describe('Bitwatch guest email confirmation UI (#742)', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('shows a failure state when the verification token is missing', async () => {
    const db = createGuestDb()
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(db.client)

    const page = await AlertVerifyPage({ searchParams: Promise.resolve({}) })
    render(page)

    expect(screen.getByRole('heading', { name: /verification failed/i })).toBeInTheDocument()
  })

  it('renders a non-mutating confirmation screen before confirming a valid link', async () => {
    const db = createGuestDb()
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(db.client)

    const page = await AlertVerifyPage({
      searchParams: Promise.resolve({ token: 'valid-verify-token-123456' }),
    })
    render(page)

    expect(screen.getByRole('heading', { name: /confirm bitwatch alerts/i })).toBeInTheDocument()
    expect(screen.getByText('Denver, CO')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /confirm email alerts/i })).toBeInTheDocument()
    expect(db.state.updates).toBe(0)
    expect(db.state.row.verified_at).toBeNull()
  })

  it('shows expired copy for an expired verification link', async () => {
    const db = createGuestDb({ verify_token_expires_at: '2020-01-01T00:00:00.000Z' })
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(db.client)

    const page = await AlertVerifyPage({
      searchParams: Promise.resolve({ token: 'valid-verify-token-123456' }),
    })
    render(page)

    expect(screen.getByRole('heading', { name: /confirmation link expired/i })).toBeInTheDocument()
    expect(screen.getByText(/expire after 24 hours/i)).toBeInTheDocument()
  })

  it('shows already-used-or-expired copy when a link has already been consumed', async () => {
    const db = createGuestDb({
      verified_at: '2026-12-01T00:00:00.000Z',
      verify_token_hash: null,
      verify_token_expires_at: null,
    })
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(db.client)

    const page = await AlertVerifyPage({
      searchParams: Promise.resolve({ token: 'valid-verify-token-123456' }),
    })
    render(page)

    expect(screen.getByRole('heading', { name: /link already used or expired/i })).toBeInTheDocument()
    expect(screen.getByText(/already confirmed your email/i)).toBeInTheDocument()
  })

  it('transitions AlertVerifyClient to confirmed state and redirects to manage link', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        locationLabel: 'Denver, CO',
        managePath: '/alerts/manage?token=g1.abc.sig&verified=1',
      }),
    } as Response) as typeof fetch

    render(<AlertVerifyClient token="valid-verify-token-123456" locationLabel="Denver, CO" />)
    fireEvent.click(screen.getByRole('button', { name: /confirm email alerts/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /email confirmed/i })).toBeInTheDocument()
    })
    expect(mockReplace).toHaveBeenCalledWith('/alerts/manage?token=g1.abc.sig&verified=1')
    expect(screen.getByRole('link', { name: /open manage link/i })).toHaveAttribute(
      'href',
      '/alerts/manage?token=g1.abc.sig&verified=1',
    )
  })

  it('shows terminal error guidance without retry when confirmation link was already used', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({
        error: 'This confirmation link has already been used, replaced by a newer request, or is invalid.',
      }),
    } as Response) as typeof fetch

    render(<AlertVerifyClient token="valid-verify-token-123456" locationLabel="Denver, CO" />)
    fireEvent.click(screen.getByRole('button', { name: /confirm email alerts/i }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/already been used/i)
    })
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('keeps a retry action after a temporary 503 failure and confirms on retry', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({ error: 'Alerts are temporarily unavailable' }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          locationLabel: 'Denver, CO',
          managePath: '/alerts/manage?token=g1.abc.sig&verified=1',
        }),
      } as Response) as typeof fetch

    render(<AlertVerifyClient token="valid-verify-token-123456" locationLabel="Denver, CO" />)
    fireEvent.click(screen.getByRole('button', { name: /confirm email alerts/i }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/temporarily unavailable/i)
    })
    const retryButton = screen.getByRole('button', { name: /try confirming again/i })
    fireEvent.click(retryButton)

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /email confirmed/i })).toBeInTheDocument()
    })
    expect(mockReplace).toHaveBeenCalledWith('/alerts/manage?token=g1.abc.sig&verified=1')
  })

  it('refreshes verification status on window focus after confirming in another tab', async () => {
    mockSearchParams = new URLSearchParams('token=pending-manage-token-123456')
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          subscriber: {
            locationLabel: 'Denver, CO',
            enabled: true,
            verified: false,
            notifyTornado: true,
            notifySevereThunderstorm: true,
            notifyFlashFlood: true,
            notifyUpgrades: true,
          },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          subscriber: {
            locationLabel: 'Denver, CO',
            enabled: true,
            verified: true,
            notifyTornado: true,
            notifySevereThunderstorm: true,
            notifyFlashFlood: true,
            notifyUpgrades: true,
          },
        }),
      } as Response) as typeof fetch

    render(<AlertManageClient />)

    await waitFor(() => {
      expect(screen.getByText(/confirm your email link first/i)).toBeInTheDocument()
    })
    expect(screen.queryByTestId('push-opt-in')).not.toBeInTheDocument()

    fireEvent(window, new Event('focus'))

    await waitFor(() => {
      expect(screen.getByTestId('push-opt-in')).toBeInTheDocument()
    })
  })

  it('shows unverified guidance and hides push opt-in on /alerts/manage before confirmation even if verified=1 is spoofed', async () => {
    mockSearchParams = new URLSearchParams('token=pending-manage-token-123456&verified=1')
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        subscriber: {
          locationLabel: 'Denver, CO',
          enabled: true,
          verified: false,
          notifyTornado: true,
          notifySevereThunderstorm: true,
          notifyFlashFlood: true,
          notifyUpgrades: true,
        },
      }),
    } as Response) as typeof fetch

    render(<AlertManageClient />)

    await waitFor(() => {
      expect(screen.getByText(/confirm your email link first/i)).toBeInTheDocument()
    })
    expect(screen.queryByTestId('push-opt-in')).not.toBeInTheDocument()
    expect(screen.queryByText(/email confirmed\./i)).not.toBeInTheDocument()
  })

  it('shows confirmation status, push opt-in, and disables controls after deletion on /alerts/manage', async () => {
    mockSearchParams = new URLSearchParams('token=verified-manage-token-123456&verified=1')
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          subscriber: {
            locationLabel: 'Denver, CO',
            enabled: true,
            verified: true,
            notifyTornado: true,
            notifySevereThunderstorm: true,
            notifyFlashFlood: true,
            notifyUpgrades: true,
          },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, status: 'deleted' }),
      } as Response) as typeof fetch

    render(<AlertManageClient />)

    await waitFor(() => {
      expect(screen.getByTestId('push-opt-in')).toBeInTheDocument()
    })
    expect(screen.getByText(/email confirmed\./i)).toBeInTheDocument()
    expect(screen.getByText(/Pin: Denver, CO/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /delete pin/i }))
    await waitFor(() => {
      expect(screen.getByText(/pin deleted\./i)).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /pause/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /resume/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /delete pin/i })).toBeDisabled()
  })
})
