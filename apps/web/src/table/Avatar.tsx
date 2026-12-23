import { hasLook, lookFor, type AvatarLook } from './avatarLooks';

function Hair({ look, layer }: { look: AvatarLook; layer: 'back' | 'front' }) {
  const c = look.hairColour;
  if (layer === 'back') {
    if (look.hair === 'long') return <path d="M11 22c0-9 6-14 13-14s13 5 13 14v14H11z" fill={c} />;
    if (look.hair === 'bun') return <circle cx="24" cy="7" r="5" fill={c} />;
    if (look.hair === 'curly')
      return (
        <g fill={c}>
          {[13, 18, 24, 30, 35].map((x, i) => (
            <circle key={x} cx={x} cy={i % 2 ? 11 : 13} r="5" />
          ))}
        </g>
      );
    return null;
  }
  switch (look.hair) {
    case 'buzz':
      return (
        <path
          d="M14 20c0-6 4-10 10-10s10 4 10 10c-3-2-6-3-10-3s-7 1-10 3z"
          fill={c}
          opacity="0.8"
        />
      );
    case 'side':
      return <path d="M13 21c0-7 5-12 11-12s11 5 11 12c-6-1-12-4-15-8-2 3-4 6-7 8z" fill={c} />;
    case 'curly':
      return <path d="M14 19c1-5 5-8 10-8s9 3 10 8c-3-2-6-3-10-3s-7 1-10 3z" fill={c} />;
    default:
      return <path d="M13 21c0-7 5-12 11-12s11 5 11 12c-3-3-7-5-11-5s-8 2-11 5z" fill={c} />;
  }
}

/** A small illustrated portrait for a bot seat, drawn inline (no image files). Decorative. */
export function Avatar({ name, size = 40 }: { name: string | undefined; size?: number }) {
  const look = lookFor(name);
  const known = hasLook(name);
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-testid="avatar"
      className="shrink-0 rounded-full bg-[radial-gradient(circle_at_50%_30%,#4b5563,#1f2329)] shadow-lg ring-3 ring-[#0f1114]"
    >
      {known ? <Portrait look={look} /> : <Silhouette />}
    </svg>
  );
}

/** People in private rooms have no drawn portrait. */
function Silhouette() {
  return (
    <g fill="#8b95a3">
      <circle cx="24" cy="19" r="9" />
      <path d="M7 48c1-12 8-17 17-17s16 5 17 17z" />
    </g>
  );
}

function Portrait({ look }: { look: AvatarLook }) {
  return (
    <>
      <Hair look={look} layer="back" />
      <path d="M6 48c1-9 8-13 18-13s17 4 18 13z" fill={look.shirt} />
      <rect x="20" y="28" width="8" height="8" rx="3" fill={look.skin} />
      <ellipse cx="24" cy="22" rx="10" ry="11.5" fill={look.skin} />
      <Hair look={look} layer="front" />
      {look.extra === 'cap' && (
        <path d="M13 18c0-6 5-10 11-10s11 4 11 10zM24 16h14v3H24z" fill={look.shirt} />
      )}
      <circle cx="20" cy="23" r="1.3" fill="#1f1b24" />
      <circle cx="28" cy="23" r="1.3" fill="#1f1b24" />
      {look.extra === 'glasses' && (
        <g fill="none" stroke="#1f1b24" strokeWidth="1.2">
          <circle cx="20" cy="23" r="3.2" />
          <circle cx="28" cy="23" r="3.2" />
          <path d="M23.2 23h1.6" />
        </g>
      )}
      {look.extra === 'earrings' && (
        <g fill="#f5c542">
          <circle cx="14" cy="27" r="1.3" />
          <circle cx="34" cy="27" r="1.3" />
        </g>
      )}
      <path
        d="M21 28q3 2.2 6 0"
        stroke="#9b4a43"
        strokeWidth="1.3"
        fill="none"
        strokeLinecap="round"
      />
    </>
  );
}
