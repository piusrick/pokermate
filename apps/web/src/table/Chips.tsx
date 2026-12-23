/** A small stack of play chips; bigger bets make a taller stack. Decorative. */
export function Chips({ amount, bigBlind }: { amount: number; bigBlind: number }) {
  const size = amount / bigBlind;
  const count = size <= 1 ? 1 : size <= 4 ? 2 : size <= 12 ? 3 : size <= 40 ? 4 : 5;
  const colours = ['#0f766e', '#b45309', '#b91c1c', '#1d4ed8', '#1f2937'];
  const height = 9 + (count - 1) * 3;
  return (
    <svg
      viewBox={`0 0 16 ${height}`}
      width={16}
      height={height}
      aria-hidden="true"
      focusable="false"
      data-testid="chips"
      data-count={count}
      className="shrink-0"
    >
      {Array.from({ length: count }, (_, i) => {
        const y = height - 5 - i * 3;
        return (
          <g key={i}>
            <path d={`M1 ${y - 1}v2a7 3 0 0 0 14 0v-2z`} fill={colours[i]} />
            <ellipse
              cx="8"
              cy={y - 1}
              rx="7"
              ry="3"
              fill={colours[i]}
              stroke="#fff"
              strokeWidth=".7"
            />
            <ellipse
              cx="8"
              cy={y - 1}
              rx="3.6"
              ry="1.4"
              fill="none"
              stroke="#fff"
              strokeDasharray="1.6 1"
              strokeWidth=".7"
            />
          </g>
        );
      })}
    </svg>
  );
}
