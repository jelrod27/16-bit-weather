import { act, renderHook } from '@testing-library/react'
import {
  BASE_ANIMATION_INTERVAL_MS,
  LATEST_FRAME_DWELL_MS,
  URL_SYNC_DEBOUNCE_MS,
} from '@/components/radar-v2/radar-constants'
import { DEFAULT_RADAR_LAYERS, DEFAULT_RADAR_TILE_PREFERENCES, type RadarFrame, type RadarMetadata } from '@/lib/radar'
import { useRadarUrlState } from '@/hooks/useRadarUrlState'

const replaceMock = jest.fn()

jest.mock('next/navigation', () => ({
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams('location=New+York&zoom=9&center=40.7%2C-74'),
}))

const frames: RadarFrame[] = [
  { timestamp: 1_700_000_000_000, isoTime: '2026-12-07T18:40:00Z', epochSeconds: 1_700_000_000, offsetMinutes: -20, isLive: false },
  { timestamp: 1_700_000_600_000, isoTime: '2026-12-07T18:50:00Z', epochSeconds: 1_700_000_600, offsetMinutes: -10, isLive: false },
  { timestamp: 1_700_001_200_000, isoTime: '2026-12-07T19:00:00Z', epochSeconds: 1_700_001_200, offsetMinutes: 0, isLive: true },
]

const stubMetadata = { frames } as unknown as RadarMetadata
const savedCamera = { latitude: 40.7, longitude: -74, zoom: 9 }

describe('useRadarUrlState playback timing and URL sync', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    replaceMock.mockReset()
    jest.spyOn(window.history, 'replaceState').mockImplementation(replaceMock)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('preserves the shared view until the first map position arrives, then syncs the paused frame', () => {
    const { rerender } = renderHook(
      ({ ready }) => useRadarUrlState({
        isFullPage: true,
        metadata: stubMetadata,
        frames,
        activeLayers: DEFAULT_RADAR_LAYERS,
        tilePreferences: DEFAULT_RADAR_TILE_PREFERENCES,
        camera: ready ? savedCamera : null,
        frameIndex: 1,
        frameIndexRef: { current: 1 },
        setFrameIndex: jest.fn(),
        isPlaying: false,
        setIsPlaying: jest.fn(),
      }),
      { initialProps: { ready: false } },
    )

    act(() => { jest.advanceTimersByTime(URL_SYNC_DEBOUNCE_MS) })
    expect(replaceMock).not.toHaveBeenCalled()

    rerender({ ready: true })
    act(() => { jest.advanceTimersByTime(URL_SYNC_DEBOUNCE_MS) })
    expect(replaceMock).toHaveBeenCalledWith(null, '',
      '/radar?location=New+York&zoom=9&center=40.7%2C-74&frame=1',
    )
  })

  it('dwells on the newest frame at load and loop rollover, and avoids history.replaceState during active playback', () => {
    const frameIndexRef = { current: 2 }
    const setFrameIndex = jest.fn((next: number) => { frameIndexRef.current = next })
    const setIsPlaying = jest.fn()

    const { rerender } = renderHook(
      ({ isPlaying, frameIndex }: { isPlaying: boolean; frameIndex: number }) =>
        useRadarUrlState({
          isFullPage: true,
          metadata: stubMetadata,
          frames,
          activeLayers: DEFAULT_RADAR_LAYERS,
          tilePreferences: DEFAULT_RADAR_TILE_PREFERENCES,
          camera: savedCamera,
          frameIndex,
          setFrameIndex,
          isPlaying,
          setIsPlaying,
          frameIndexRef,
          isFrameLoadingRef: { current: false },
        }),
      { initialProps: { isPlaying: true, frameIndex: 2 } },
    )

    // Still anchored on newest frame after one normal step (500ms).
    act(() => { jest.advanceTimersByTime(BASE_ANIMATION_INTERVAL_MS) })
    expect(setFrameIndex).not.toHaveBeenCalled()
    expect(replaceMock).not.toHaveBeenCalled()

    // Wraps to frame 0 once the latest-frame dwell elapses.
    act(() => { jest.advanceTimersByTime(LATEST_FRAME_DWELL_MS - BASE_ANIMATION_INTERVAL_MS) })
    expect(setFrameIndex).toHaveBeenLastCalledWith(0)

    // Normal 500ms step advances 0 -> 1 -> 2.
    act(() => { jest.advanceTimersByTime(BASE_ANIMATION_INTERVAL_MS) })
    expect(setFrameIndex).toHaveBeenLastCalledWith(1)
    act(() => { jest.advanceTimersByTime(BASE_ANIMATION_INTERVAL_MS) })
    expect(setFrameIndex).toHaveBeenLastCalledWith(2)

    // No history.replaceState churn while playing.
    expect(replaceMock).not.toHaveBeenCalled()

    // Pausing on a historical frame syncs the URL after debounce.
    rerender({ isPlaying: false, frameIndex: 1 })
    act(() => { jest.advanceTimersByTime(URL_SYNC_DEBOUNCE_MS) })
    expect(replaceMock).toHaveBeenCalledWith(null, '',
      '/radar?location=New+York&zoom=9&center=40.7%2C-74&frame=1',
    )
  })

  it('syncs layer changes to the URL during active playback without emitting per-frame URL updates', () => {
    const frameIndexRef = { current: 1 }
    const setFrameIndex = jest.fn((next: number) => { frameIndexRef.current = next })

    const { rerender } = renderHook(
      ({ activeLayers, frameIndex }: { activeLayers: typeof DEFAULT_RADAR_LAYERS; frameIndex: number }) =>
        useRadarUrlState({
          isFullPage: true,
          metadata: stubMetadata,
          frames,
          activeLayers,
          tilePreferences: DEFAULT_RADAR_TILE_PREFERENCES,
          camera: savedCamera,
          frameIndex,
          setFrameIndex,
          isPlaying: true,
          setIsPlaying: jest.fn(),
          frameIndexRef,
          isFrameLoadingRef: { current: false },
        }),
      { initialProps: { activeLayers: DEFAULT_RADAR_LAYERS, frameIndex: 1 } },
    )

    // Advancing frames during playback does not trigger history.replaceState.
    rerender({ activeLayers: DEFAULT_RADAR_LAYERS, frameIndex: 2 })
    act(() => { jest.advanceTimersByTime(URL_SYNC_DEBOUNCE_MS) })
    expect(replaceMock).not.toHaveBeenCalled()

    // Changing layers while playing updates the shareable URL without adding a frame param.
    rerender({
      activeLayers: { ...DEFAULT_RADAR_LAYERS, alerts: true, stormReports: true },
      frameIndex: 0,
    })
    act(() => { jest.advanceTimersByTime(URL_SYNC_DEBOUNCE_MS) })
    expect(replaceMock).toHaveBeenCalledWith(null, '',
      '/radar?location=New+York&layers=precip%2Calerts%2CstormReports&zoom=9&center=40.7%2C-74',
    )
  })

  it('holds the current frame while its tiles are still loading so the timestamp stays synced', () => {
    const frameIndexRef = { current: 0 }
    const isFrameLoadingRef = { current: true }
    const setFrameIndex = jest.fn((next: number) => { frameIndexRef.current = next })

    renderHook(() =>
      useRadarUrlState({
        isFullPage: true,
        metadata: stubMetadata,
        frames,
        activeLayers: DEFAULT_RADAR_LAYERS,
        tilePreferences: DEFAULT_RADAR_TILE_PREFERENCES,
        camera: null,
        frameIndex: 0,
        setFrameIndex,
        isPlaying: true,
        setIsPlaying: jest.fn(),
        frameIndexRef,
        isFrameLoadingRef,
      }),
    )

    act(() => { jest.advanceTimersByTime(BASE_ANIMATION_INTERVAL_MS) })
    expect(setFrameIndex).not.toHaveBeenCalled()

    isFrameLoadingRef.current = false
    act(() => { jest.advanceTimersByTime(150) })
    expect(setFrameIndex).toHaveBeenCalledWith(1)
  })

  it('bounds a stalled forecast even on the last frame, reports the gap and keeps looping', () => {
    const setFrameIndex = jest.fn()
    const forecast = [...frames, { ...frames[2], isForecast: true, isLive: false }]
    const frameIndexRef = { current: 3 }
    const isFrameLoadingRef = { current: true }
    const { result } = renderHook(() => useRadarUrlState({
      isFullPage: true, metadata: stubMetadata, frames: forecast, activeLayers: DEFAULT_RADAR_LAYERS,
      tilePreferences: DEFAULT_RADAR_TILE_PREFERENCES, camera: null, frameIndex: 3, setFrameIndex,
      isPlaying: true, setIsPlaying: jest.fn(), frameIndexRef, isFrameLoadingRef,
    }))
    act(() => { jest.advanceTimersByTime(2999) })
    expect(setFrameIndex).not.toHaveBeenCalled()
    act(() => { jest.advanceTimersByTime(1) })
    expect(setFrameIndex).toHaveBeenCalledWith(0)
    expect(result.current.skippedFrame).toBe(4)
    isFrameLoadingRef.current = false
    act(() => { jest.advanceTimersByTime(BASE_ANIMATION_INTERVAL_MS) })
    expect(setFrameIndex).toHaveBeenLastCalledWith(1)
    act(() => { jest.advanceTimersByTime(2500) })
    expect(result.current.skippedFrame).toBeUndefined()
  })

  it('keeps the current deadline when changing speed and uses the new speed on the next frame', () => {
    const setFrameIndex = jest.fn()
    const frameIndexRef = { current: 0 }
    const isFrameLoadingRef = { current: true }
    const { result } = renderHook(() => useRadarUrlState({
      isFullPage: true, metadata: stubMetadata, frames, activeLayers: DEFAULT_RADAR_LAYERS,
      tilePreferences: DEFAULT_RADAR_TILE_PREFERENCES, camera: null, frameIndex: 0, setFrameIndex,
      isPlaying: true, setIsPlaying: jest.fn(), frameIndexRef, isFrameLoadingRef,
    }))
    act(() => { jest.advanceTimersByTime(2900) })
    act(() => result.current.setSpeed(2))
    act(() => { jest.advanceTimersByTime(100) })
    expect(setFrameIndex).toHaveBeenCalledWith(1)
    expect(result.current.skippedFrame).toBe(1)
    isFrameLoadingRef.current = false
    act(() => { jest.advanceTimersByTime(BASE_ANIMATION_INTERVAL_MS / 2) })
    expect(setFrameIndex).toHaveBeenLastCalledWith(2)
  })

  it('advances after the max load-wait timeout so stalled tiles never strand playback', () => {
    const frameIndexRef = { current: 0 }
    const isFrameLoadingRef = { current: true }
    const setFrameIndex = jest.fn((next: number) => { frameIndexRef.current = next })

    renderHook(() =>
      useRadarUrlState({
        isFullPage: true,
        metadata: stubMetadata,
        frames,
        activeLayers: DEFAULT_RADAR_LAYERS,
        tilePreferences: DEFAULT_RADAR_TILE_PREFERENCES,
        camera: null,
        frameIndex: 0,
        setFrameIndex,
        isPlaying: true,
        setIsPlaying: jest.fn(),
        frameIndexRef,
        isFrameLoadingRef,
      }),
    )

    act(() => { jest.advanceTimersByTime(BASE_ANIMATION_INTERVAL_MS + 2400) })
    expect(setFrameIndex).not.toHaveBeenCalled()

    act(() => { jest.advanceTimersByTime(300) })
    expect(setFrameIndex).toHaveBeenCalledWith(1)
  })

  it('starts immediately from frame 0 when pressing Play on the newest frame, and Latest targets the newest observation over forecast frames', () => {
    const withForecast: RadarFrame[] = [
      ...frames,
      { timestamp: 1_700_001_800_000, isoTime: '2026-12-07T19:10:00Z', epochSeconds: 1_700_001_800, offsetMinutes: 10, isLive: false, isForecast: true },
    ]
    const frameIndexRef = { current: 3 }
    const setFrameIndex = jest.fn((next: number) => { frameIndexRef.current = next })
    const setIsPlaying = jest.fn()

    const { result } = renderHook(() =>
      useRadarUrlState({
        isFullPage: true,
        metadata: { frames: withForecast } as unknown as RadarMetadata,
        frames: withForecast,
        activeLayers: DEFAULT_RADAR_LAYERS,
        tilePreferences: DEFAULT_RADAR_TILE_PREFERENCES,
        camera: null,
        frameIndex: 3,
        setFrameIndex,
        isPlaying: false,
        setIsPlaying,
        frameIndexRef,
      }),
    )

    act(() => { result.current.handlePlayPause() })
    expect(setFrameIndex).toHaveBeenCalledWith(0)
    expect(setIsPlaying).toHaveBeenCalledWith(true)

    act(() => { result.current.handleLiveTap() })
    expect(setFrameIndex).toHaveBeenLastCalledWith(2)
    expect(setIsPlaying).toHaveBeenLastCalledWith(false)
  })
})
