import { shouldAutoplayRadar } from '@/lib/radar/radar-motion'

describe('shouldAutoplayRadar', () => {
  it('waits for Play on phones even when motion is allowed', () => {
    expect(shouldAutoplayRadar(true, false, true)).toBe(false)
  })

  it.each([
    [true, false, true],
    [true, true, false],
    [false, false, false],
    [false, true, false],
  ])('fullPage=%s reduced=%s returns %s', (fullPage, reduced, expected) => {
    expect(shouldAutoplayRadar(fullPage, reduced)).toBe(expected)
  })
})
