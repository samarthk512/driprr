/** The app's mark, repeated along a rail. One hanger is chalked: the one you will wear. */
const HANGERS = [
  { x: 40 },
  { x: 118 },
  { x: 168 },
  { x: 292, chalked: true },
  { x: 402 },
  { x: 446 },
  { x: 540 },
];

export function HangerRail({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 600 130"
      preserveAspectRatio="xMidYMin slice"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`w-full min-w-[36rem] ${className}`}
    >
      <path d="M-20 20H620" stroke="currentColor" strokeWidth="2.5" />
      {HANGERS.map(({ x, chalked }) => (
        <g
          key={x}
          transform={`translate(${x} 11)`}
          className={chalked ? "stroke-[#2450b5]" : "stroke-current"}
          strokeWidth={chalked ? 3 : 2}
        >
          <path d="M0 34v-7c0-6 10-7 10-17a10 10 0 0 0-20 0" />
          <path d="M0 34 47 68c5 4 3 9-3 9H-44c-6 0-8-5-3-9Z" />
        </g>
      ))}
    </svg>
  );
}
