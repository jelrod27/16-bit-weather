import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PushOptIn } from '@/components/alerts/push-opt-in'
import { useAuth } from '@/lib/auth'

jest.mock('@/lib/auth', () => ({
  useAuth: jest.fn(),
}))

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/device-token-1'

describe('PushOptIn client lifecycle (#744)', () => {
  const VAPID_KEY = 'AQID' // decodes to [1, 2, 3]
  const OLD_VAPID_KEY = new Uint8Array([9, 9, 9]).buffer
  const CURRENT_VAPID_KEY = new Uint8Array([1, 2, 3]).buffer

  const originalFetch = global.fetch
  let getSubscription: jest.Mock
  let getRegistration: jest.Mock
  let requestPermissionMock: jest.Mock
  let subscribeMock: jest.Mock
  let unsubscribeMock: jest.Mock
  let fetchMock: jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    unsubscribeMock = jest.fn().mockResolvedValue(true)
    getSubscription = jest.fn().mockResolvedValue(null)
    subscribeMock = jest.fn()
    requestPermissionMock = jest.fn().mockResolvedValue('granted')

    Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true })
    Object.defineProperty(window, 'Notification', {
      value: { requestPermission: requestPermissionMock },
      configurable: true,
    })
    const registration = {
      pushManager: {
        getSubscription,
        subscribe: subscribeMock,
      },
    }
    getRegistration = jest.fn().mockResolvedValue(registration)
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: jest.fn().mockResolvedValue(registration),
        getRegistration,
        ready: Promise.resolve(registration),
      },
      configurable: true,
    })

    fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/push/vapid-public') {
        return { ok: true, json: async () => ({ publicKey: VAPID_KEY }) } as Response
      }
      if (url === '/api/push/subscribe' && (init?.method === 'POST' || init?.method === 'DELETE')) {
        return { ok: true, json: async () => ({ ok: true }) } as Response
      }
      throw new Error(`Unexpected fetch ${url}`)
    })
    global.fetch = fetchMock as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('reuses a matching existing subscription on repeat registration and supports disabling', async () => {
    jest.mocked(useAuth).mockReturnValue({ user: { id: 'user-a' } } as never)
    getSubscription.mockResolvedValue({
      endpoint: ENDPOINT,
      options: { applicationServerKey: CURRENT_VAPID_KEY },
      toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p256dh-existing', auth: 'auth-existing' } }),
      unsubscribe: unsubscribeMock,
    })

    render(<PushOptIn />)
    const enableButton = await screen.findByRole('button', { name: /enable browser alerts/i })
    fireEvent.click(enableButton)

    await waitFor(() => {
      expect(screen.getByText(/browser alerts enabled for this device/i)).toBeInTheDocument()
    })
    expect(subscribeMock).not.toHaveBeenCalled()
    expect(unsubscribeMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /disable browser alerts/i }))
    await waitFor(() => {
      expect(screen.getByText(/browser alerts disabled for this device/i)).toBeInTheDocument()
    })
    expect(unsubscribeMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/push/subscribe',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('replaces a stale subscription when the VAPID applicationServerKey changes', async () => {
    jest.mocked(useAuth).mockReturnValue({ user: { id: 'user-a' } } as never)
    getSubscription.mockResolvedValue({
      endpoint: 'https://fcm.googleapis.com/fcm/send/old-key-endpoint',
      options: { applicationServerKey: OLD_VAPID_KEY },
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/old-key-endpoint',
        keys: { p256dh: 'old-p256dh-key', auth: 'old-auth-key' },
      }),
      unsubscribe: unsubscribeMock,
    })
    subscribeMock.mockResolvedValueOnce({
      endpoint: ENDPOINT,
      toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'new-p256dh-key', auth: 'new-auth-key' } }),
    })

    render(<PushOptIn />)
    fireEvent.click(await screen.findByRole('button', { name: /enable browser alerts/i }))

    await waitFor(() => {
      expect(screen.getByText(/browser alerts enabled for this device/i)).toBeInTheDocument()
    })
    expect(unsubscribeMock).toHaveBeenCalledTimes(1)
    expect(subscribeMock).toHaveBeenCalledTimes(1)
  })

  it('replaces an existing subscription when applicationServerKey cannot be verified', async () => {
    jest.mocked(useAuth).mockReturnValue({ user: { id: 'user-a' } } as never)
    getSubscription.mockResolvedValue({
      endpoint: 'https://fcm.googleapis.com/fcm/send/unknown-key-endpoint',
      options: { applicationServerKey: null },
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/unknown-key-endpoint',
        keys: { p256dh: 'old-p256dh-key', auth: 'old-auth-key' },
      }),
      unsubscribe: unsubscribeMock,
    })
    subscribeMock.mockResolvedValueOnce({
      endpoint: ENDPOINT,
      toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'new-p256dh-key', auth: 'new-auth-key' } }),
    })

    render(<PushOptIn />)
    fireEvent.click(await screen.findByRole('button', { name: /enable browser alerts/i }))

    await waitFor(() => {
      expect(screen.getByText(/browser alerts enabled for this device/i)).toBeInTheDocument()
    })
    expect(unsubscribeMock).toHaveBeenCalledTimes(1)
    expect(subscribeMock).toHaveBeenCalledTimes(1)
  })

  it('resets local enabled state when the signed-in user changes', async () => {
    jest.mocked(useAuth).mockReturnValue({ user: { id: 'user-a' } } as never)
    getSubscription.mockResolvedValue({
      endpoint: ENDPOINT,
      options: { applicationServerKey: CURRENT_VAPID_KEY },
      toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p256dh-existing', auth: 'auth-existing' } }),
      unsubscribe: unsubscribeMock,
    })

    const { rerender } = render(<PushOptIn />)
    fireEvent.click(await screen.findByRole('button', { name: /enable browser alerts/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /refresh browser alerts/i })).toBeInTheDocument()
    })

    jest.mocked(useAuth).mockReturnValue({ user: { id: 'user-b' } } as never)
    rerender(<PushOptIn />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /enable browser alerts/i })).toBeInTheDocument()
    })
    expect(screen.queryByText(/browser alerts enabled for this device/i)).not.toBeInTheDocument()
  })

  it('exposes Disable browser alerts after reload for an existing browser subscription without requesting permission', async () => {
    jest.mocked(useAuth).mockReturnValue({ user: { id: 'user-a' } } as never)
    getSubscription.mockResolvedValue({
      endpoint: ENDPOINT,
      options: { applicationServerKey: CURRENT_VAPID_KEY },
      toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p256dh-existing', auth: 'auth-existing' } }),
      unsubscribe: unsubscribeMock,
    })

    render(<PushOptIn />)
    const disableButton = await screen.findByRole('button', { name: /disable browser alerts/i })
    expect(requestPermissionMock).not.toHaveBeenCalled()

    fireEvent.click(disableButton)
    await waitFor(() => {
      expect(screen.getByText(/browser alerts disabled for this device/i)).toBeInTheDocument()
    })
    expect(unsubscribeMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/push/subscribe',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('ignores a stale in-flight enable() completion after the signed-in user switches', async () => {
    jest.mocked(useAuth).mockReturnValue({ user: { id: 'user-a' } } as never)
    getSubscription.mockResolvedValue({
      endpoint: ENDPOINT,
      options: { applicationServerKey: CURRENT_VAPID_KEY },
      toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p256dh-existing', auth: 'auth-existing' } }),
      unsubscribe: unsubscribeMock,
    })

    let resolvePost!: (value: Response) => void
    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/push/vapid-public') {
        return Promise.resolve({ ok: true, json: async () => ({ publicKey: VAPID_KEY }) } as Response)
      }
      if (url === '/api/push/subscribe' && init?.method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolvePost = resolve
        })
      }
      throw new Error(`Unexpected fetch ${url}`)
    })

    const { rerender } = render(<PushOptIn />)
    fireEvent.click(await screen.findByRole('button', { name: /enable browser alerts/i }))
    await waitFor(() => {
      expect(resolvePost).toBeDefined()
    })

    // Account switches to user-b while user-a's POST is still pending
    jest.mocked(useAuth).mockReturnValue({ user: { id: 'user-b' } } as never)
    rerender(<PushOptIn />)

    resolvePost({ ok: true, json: async () => ({ ok: true }) } as Response)
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(screen.getByRole('button', { name: /enable browser alerts/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /refresh browser alerts/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/browser alerts enabled for this device/i)).not.toBeInTheDocument()
  })
})
