// Rounded ticks for a linear axis. Only labels are scaled by 10^power.
export function axisTicks(
  low: number,
  high: number,
  count: number,
  given?: number,
) {
  const rough = (high - low) / count,
    base = 10 ** Math.floor(Math.log10(rough));
  const step =
    given ??
    base * ([1, 2, 2.5, 5, 10].find((n) => n >= rough / base - 1e-10) ?? 10);
  const top = Math.max(Math.abs(low), Math.abs(high)),
    magnitude = Math.floor(Math.log10(top) + 1e-9),
    power = magnitude <= -3 || magnitude >= 4 ? magnitude : 0;
  const ticks: number[] = [];
  const start = Math.ceil(low / step - 1e-9);
  for (let i = 0; i <= 2 * count + 2; i++) {
    const v = (start + i) * step;
    if (v > high + step * 1e-9) break;
    ticks.push(v);
  }
  // Give every label on an axis the same number of decimals.
  const unit = step / 10 ** power;
  let places = 0;
  while (
    places < 10 &&
    Math.abs(unit * 10 ** places - Math.round(unit * 10 ** places)) > 1e-6
  )
    places++;
  return {
    ticks,
    step,
    power,
    label: (v: number) =>
      (v / 10 ** power)
        .toFixed(places)
        .replace(/^-(0\.?0*)$/, "$1")
        .replace("-", "−"),
  };
}
// Extend a data range outward to whole tick intervals.
export function roundRange(low: number, high: number, count: number) {
  const { step } = axisTicks(low, high, count);
  return [
    Math.floor(low / step + 1e-9) * step,
    Math.ceil(high / step - 1e-9) * step,
    step,
  ];
}
