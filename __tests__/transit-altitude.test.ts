import { transitAltitude } from '@/lib/stargazer/object-guides'

it('distinguishes overhead, horizon and targets that never rise in either hemisphere', () => {
  expect(transitAltitude(40, 40)).toBe(90)
  expect(transitAltitude(0, -20)).toBe(70)
  expect(transitAltitude(40, -50)).toBe(0)
  expect(transitAltitude(-40, 60)).toBe(-10)
  expect(transitAltitude(40, -60)).toBe(-10)
})
