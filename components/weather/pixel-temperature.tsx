/** Real text keeps signs, units and narrow digits readable at any zoom.
 * Keep the type smooth against the pixel landscape. */
export function PixelTemperature({ value, unit }: { value: number; unit: string }): React.JSX.Element {
  const reading = String(Math.round(value))
  return (
    <p data-testid="temperature-value" className="pixel-temperature" data-long={reading.length > 2}>
      {reading}<span className="temperature-unit">°{unit.replace('°', '')}</span>
    </p>
  )
}
