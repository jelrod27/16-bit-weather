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
    instruction: 'Allow extra travel time and monitor local NWS updates.',
    areaDesc: `County ${index}, US`,
    sent: '2026-12-09T00:00:00Z',
    effective: '2026-12-09T00:00:00Z',
    ends: '2026-12-09T12:00:00Z',
    expires: '2026-12-09T12:00:00Z',
    response: 'Execute',
    sender: 'w-nws.webmaster@noaa.gov',
    senderName: 'NWS',
    geometry: null,
    hazard: {
      maxWindGustMph: null,
      maxHailInches: null,
      windThreat: null,
      hailThreat: null,
      tornadoDetection: null,
      tornadoDamageThreat: null,
      thunderstormDamageThreat: null,
      flashFloodDetection: null,
      flashFloodDamageThreat: null,
      spoutTag: null,
      source: 'none',
    },
    messageType: 'Alert',
    warningEventId: `nws-alert-${index}`,
    vtecAction: 'NEW',
    vtecRaw: [],
    ugc: [],
    affectedZones: [],
    motion: null,
  }
}

describe('AlertLane progressive rendering', () => {
  it('keeps commas within area names, counts additional areas and expands the selected alert', () => {
    const alert = { ...makeAlert(1), areaDesc: 'Monroe, NY; Wayne, NY; Ontario, NY; Yates, NY' }
    const props = { title: 'Elsewhere in the US', alerts: [alert], onSelect: jest.fn(), empty: '' }
    const { rerender } = render(<AlertLane {...props} selectedId={null} />)
    expect(screen.getByText('Monroe, NY; Wayne, NY')).toBeVisible()
    expect(screen.getByText('+2 more')).toBeVisible()
    expect(screen.getByRole('button')).toHaveAccessibleName(/Ontario, NY; Yates, NY/)
    rerender(<AlertLane {...props} selectedId={alert.id} />)
    expect(screen.getByText(alert.areaDesc)).toBeVisible()
    expect(screen.queryByText('+2 more')).not.toBeInTheDocument()
  })

  it('caps large national alert lanes, reveals more on demand, and moves focus to the first newly revealed alert', () => {
    const alerts = Array.from({ length: INITIAL_VISIBLE_ALERTS + 42 }, (_, idx) => makeAlert(idx + 1))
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

    // Intermediate reveal: 42 remaining -> reveals 30, focuses alert 31
    const firstShowMore = screen.getByRole('button', { name: /Show more \(42 remaining\)/ })
    fireEvent.click(firstShowMore)

    const firstRevealed = screen.getByRole('button', {
      name: new RegExp(`Winter Weather Advisory ${INITIAL_VISIBLE_ALERTS + 1}\\b`),
    })
    expect(firstRevealed).toHaveFocus()

    // Final reveal: 12 remaining -> button disappears, focuses alert 61
    const finalShowMore = screen.getByRole('button', { name: /Show more \(12 remaining\)/ })
    fireEvent.click(finalShowMore)

    const secondRevealed = screen.getByRole('button', {
      name: new RegExp(`Winter Weather Advisory ${INITIAL_VISIBLE_ALERTS + 31}\\b`),
    })
    expect(secondRevealed).toHaveFocus()
    expect(screen.getByText(`Winter Weather Advisory ${INITIAL_VISIBLE_ALERTS + 42}`)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument()
  })
})
