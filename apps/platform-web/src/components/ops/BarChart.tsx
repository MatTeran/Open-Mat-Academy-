/** Small dependency-free bar chart (server-rendered SVG). */
export function BarChart({
  data,
  height = 160,
  label,
}: {
  data: { x: string; y: number }[];
  height?: number;
  label: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.y));
  const w = 100 / Math.max(1, data.length);
  const total = data.reduce((t, d) => t + d.y, 0);
  return (
    <figure>
      <svg viewBox={`0 0 100 ${height / 4}`} preserveAspectRatio="none" className="h-40 w-full" role="img" aria-label={label}>
        {data.map((d, i) => {
          const h = (d.y / max) * (height / 4 - 2);
          return (
            <rect key={d.x} x={i * w + w * 0.15} y={height / 4 - h} width={w * 0.7} height={h} className="fill-bronze/70">
              <title>{`${d.x}: ${d.y}`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex justify-between text-xs text-mute">
        <span>{data[0]?.x ?? ''}</span>
        <span>{label} · {total} total · busiest day {max}</span>
        <span>{data[data.length - 1]?.x ?? ''}</span>
      </figcaption>
    </figure>
  );
}
