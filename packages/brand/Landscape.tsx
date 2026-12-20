// Deterministic pen strokes keep the engraving stable across renders.
export function Landscape() {
  let seed = 83;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const strokes = Array.from({ length: 86 }, () => {
    const x = 256 + random() * 70,
      y = 95 + random() * 8,
      dx = (x - 291) * 6 + random() * 35 - 18;
    return (
      <path
        key={x}
        d={`M${x} ${y} q${dx * 0.22} ${35 + random() * 30} ${dx} 121 l${random() * 9} 0Z`}
      />
    );
  });
  function ridge(y: number, amplitude: number) {
    return (
      "M0 300 " +
      Array.from(
        { length: 540 },
        (_, x) =>
          `L${x} ${y + amplitude * (Math.sin(x / 55) + 0.23 * Math.sin(x / 17)) - random() * 8}`,
      ).join(" ") +
      " V300Z"
    );
  }
  return (
    <svg aria-hidden className="art" viewBox="0 0 530 300" fill="#1c1b18">
      <defs>
        <pattern id="tone" width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".85" />
        </pattern>
        <clipPath id="peak">
          <path d="M20 232 Q198 179 254 99 L264 101 270 96 282 99 293 95 300 99 319 97 Q385 173 540 209V300H20Z" />
        </clipPath>
      </defs>
      <circle cx="356" cy="123" r="98" fill="#c8312b" />
      <path
        fill="#f7f3ea"
        d="M172 76h194l-94 4H122Z M370 116l180-8v7Z M263 55h58l-87 3Z"
      />
      <path d={ridge(195, 21)} fill="url(#tone)" />
      <g clipPath="url(#peak)">
        <path fill="#f7f3ea" d="M0 0h540v300H0z" />
        {strokes}
        <path d="M291 95l27 46-6-4 38 53-11-7 39 48h170V65Z" />
        <path
          d="M0 229l180-58 42-30-7 16 30-21-60 77 73-57-10 55 130 45H0Z"
          fill="url(#tone)"
        />
      </g>
      <path d={ridge(221, 15)} fill="#77766d" />
      <path d={ridge(235, 18)} />
      <g fill="none" stroke="currentColor">
        {[0, 7, 14, 29].map((i) => (
          <path
            key={i}
            d={`M64 ${111 + i} Q228 ${204 + i * 1.5} 462 ${47 + i} L540 ${69 + i}`}
          />
        ))}
        <path
          strokeWidth="2"
          d="M161 65q7 0 10 5q1-5 9-8M185 51q6 1 7 4q1-3 6-5M132 82q5 0 7 4q1-4 7-5"
        />
      </g>
      {[
        [460, 32, 1],
        [83, 113, 0.56],
      ].map(([x, y, k]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
          <path d="M-4 0h8l3 300H-7ZM-35 17h70v4h-70ZM-24 39h48v5h-48ZM6 60h17v35H6Z" />
          {[-30, -17, 18, 30].map((n) => (
            <rect key={n} x={n} y="10" width="4" height="10" />
          ))}
        </g>
      ))}
    </svg>
  );
}
