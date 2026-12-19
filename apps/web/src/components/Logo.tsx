/** Simple chip-and-spade mark, drawn inline so it works offline. Decorative only. */
export function Logo() {
  return (
    <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="30" className="fill-accent" />
      <circle cx="32" cy="32" r="22" fill="white" />
      <circle
        cx="32"
        cy="32"
        r="26"
        fill="none"
        stroke="white"
        strokeWidth="4"
        strokeDasharray="8 8.33"
      />
      <path
        d="M32 18c-6 7-12 11-12 17a6 6 0 0 0 10 4.5L28 46h8l-2-6.5A6 6 0 0 0 44 35c0-6-6-10-12-17z"
        className="fill-accent-strong"
      />
    </svg>
  );
}
