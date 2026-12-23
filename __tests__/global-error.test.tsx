import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import GlobalError from '@/app/global-error'

afterEach(() => {
  jest.restoreAllMocks()
  jest.resetModules()
})

it('reports the application error once the reporting module loads', async () => {
  const captureException = jest.fn()
  jest.doMock('@sentry/nextjs', () => ({ captureException }))
  const error = new Error('Application failed')
  render(<GlobalError error={error} reset={jest.fn()} />, { container: document })
  await waitFor(() => expect(captureException).toHaveBeenCalledWith(error))
})

it.each(['import', 'capture'])('keeps recovery controls usable after a reporting %s failure', async stage => {
  const error = new Error('Application failed')
  const reportingError = new Error('Reporter unavailable')
  jest.doMock('@sentry/nextjs', () => {
    if (stage === 'import') throw reportingError
    return { captureException: () => { throw reportingError } }
  })
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {})
  const reset = jest.fn()
  render(<GlobalError error={error} reset={reset} />, { container: document })
  await waitFor(() => expect(warning).toHaveBeenCalledWith(
    'Unable to report the application error.', { error, reportingError },
  ))
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(reset).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/')
})
