import { act, render, screen } from '@testing-library/react'
import AuthResultPage from '@/app/auth/result/page'

const mockPush = jest.fn()
const mockRouter = { push: mockPush }
let mockSearchParams = new URLSearchParams()

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => mockSearchParams,
}))

describe('authentication result navigation', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockPush.mockReset()
  })

  afterEach(() => jest.useRealTimers())

  it('pairs the Home label with the theme background while the result is loading', () => {
    mockSearchParams = new URLSearchParams()
    const pending = new Promise<never>(() => {})
    const get = jest.spyOn(mockSearchParams, 'get').mockImplementation(() => { throw pending })
    try {
      render(<AuthResultPage />)
      expect(screen.getByText('Processing...')).toBeVisible()
      const home = screen.getByRole('link', { name: '16-Bit Weather home' })
      expect(home).toHaveClass('text-foreground')
      expect(home.closest('.bg-background')).not.toBeNull()
    } finally {
      get.mockRestore()
    }
  })

  it.each(['private detail%', 'constructor', '__proto__'])('discards unknown error %s', (error) => {
    mockSearchParams = new URLSearchParams({ error, success: 'true' })
    render(<AuthResultPage />)
    expect(screen.getByRole('link', { name: '16-Bit Weather home' })).toHaveAttribute('href', '/')
    expect(screen.queryByText(error, { exact: false })).not.toBeInTheDocument()
    act(() => jest.advanceTimersByTime(3000))
    expect(mockPush).toHaveBeenCalledWith('/auth?error=auth_failed')
  })

  it.each([
    ['https://example.invalid/landing', '/dashboard'],
    ['//example.invalid/landing', '/dashboard'],
    ['/\\example.invalid/landing', '/dashboard'],
    ['javascript:alert(1)', '/dashboard'],
    [null, '/dashboard'],
    ['/dashboard', '/dashboard'],
    ['/weather/london', '/weather/london'],
    ['/weather/london?units=metric#forecast', '/weather/london?units=metric#forecast'],
  ])('navigates safely for next=%s', (next, expected) => {
    mockSearchParams = new URLSearchParams({ success: 'true' })
    if (next !== null) mockSearchParams.set('next', next)
    render(<AuthResultPage />)
    for (let i = 0; i < 3; i++) act(() => jest.advanceTimersByTime(1000))
    expect(mockPush).toHaveBeenCalledWith(expected)
    if (expected === '/dashboard') {
      expect(screen.getByText(/Heading to your dashboard/)).toBeInTheDocument()
    }
  })

  it('validates a destination after search parameters decode it', () => {
    mockSearchParams = new URLSearchParams('success=true&next=https%3A%2F%2Fexample.invalid')
    render(<AuthResultPage />)
    for (let i = 0; i < 3; i++) act(() => jest.advanceTimersByTime(1000))
    expect(mockPush).toHaveBeenCalledWith('/dashboard')
  })
})
