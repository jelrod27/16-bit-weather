export function shouldAutoplayRadar(
  isFullPage: boolean,
  prefersReducedMotion: boolean,
  compactViewport = false,
): boolean {
  // Start phones on the latest observation. A single animation loop can
  // download hundreds of tiles even if the viewer only wants current rain.
  return isFullPage && !prefersReducedMotion && !compactViewport
}
