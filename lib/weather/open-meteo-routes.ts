// Both sides of the weather relay must agree on the exact destination.
export function providerOrigin(path: string): string | undefined {
  if (path === '/v1/forecast') return 'https://api.open-meteo.com'
  if (path === '/v1/air-quality') return 'https://air-quality-api.open-meteo.com'
}
