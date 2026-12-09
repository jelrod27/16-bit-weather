import { fireEvent, render, screen } from '@testing-library/react'
import { AlertLane, INITIAL_VISIBLE_ALERTS } from '@/components/warnings/alert-lane'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

function makeAlert(index: number): NWSAlertDetail {
  return {
    id: `alert-${index}`,
    event: `Winter Weather Advisory ${index}`,
    severity: 'Moderate',
    certainty: 'Likely',
    urgency: 'Expected',
    headline: `Advisory ${index}`,
    description: `Description ${index}`,
    instruction: null,
    areaDesc: `County ${index}, US`,
    onset: '2026-12-09T00:00:00Z',
    expires: '2026-12-09T12:00:00Z',
    senderName: 'NWS',
    geometry: null,
    states: ['US'],
  } as unknown as NWSAlertDetail
}

describe('AlertLane progressive rendering', () => {
  it('caps large national alert lanes at INITIAL_VISIBLE_ALERTS and reveals more on demand', () => {
    const alerts = Array.from({ length: INITIAL_VISIBLE_ALERTS + 12 }, (_, idx) => makeAlert(idx + 1))
    const onSelect = jest.fn()

    render(
      <AlertLane
        title="Elsewhere in the US"
        alerts={alerts}
        selectedId={null}
        onSelect={onSelect}
        empty="No alerts."
      />,
    )

    expect(screen.getByText('Winter Weather Advisory 1')).toBeInTheDocument()
    expect(screen.queryByText(`Winter Weather Advisory ${INITIAL_VISIBLE_ALERTS + 1}`)).not.toBeInTheDocument()

    const showMore = screen.getByRole('button', { name: /Show more \(12 remaining\)/ })
    fireEvent.click(showMore)

    expect(screen.getByText(`Winter Weather Advisory ${INITIAL_VISIBLE_ALERTS + 12}`)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument()
  })
})
