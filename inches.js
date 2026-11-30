// Preserve exact common inch fractions; measured mesh spans use hundredths.
export function inchValue(mm) {
  const inches = mm / 25.4, eighths = Math.round(inches * 8);
  if (Math.abs(inches - eighths / 8) < 0.00001) {
    const whole = Math.floor(eighths / 8);
    return (whole || eighths === 0 ? String(whole) : "") + ["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"][eighths % 8];
  }
  return inches.toFixed(2);
}
export const inchLabel = mm => inchValue(mm) + " in";
