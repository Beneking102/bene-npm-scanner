/** A package inside a package: the one a quick look would miss. */
export function LogoMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="logo-edge" x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8df3c8" />
          <stop offset="1" stopColor="#56c5dc" />
        </linearGradient>
      </defs>
      <rect x="2.5" y="2.5" width="27" height="27" rx="8" fill="#67e8b0" fillOpacity=".1" stroke="url(#logo-edge)" strokeWidth="2.5" />
      <rect x="8.5" y="8.5" width="6" height="6" rx="2" fill="#67e8b0" fillOpacity=".38" />
      <rect x="17.5" y="8.5" width="6" height="6" rx="2" fill="#67e8b0" fillOpacity=".38" />
      <rect x="8.5" y="17.5" width="6" height="6" rx="2" fill="#67e8b0" fillOpacity=".38" />
      <rect x="16.5" y="16.5" width="8" height="8" rx="2.5" fill="#ff7486" />
    </svg>
  );
}
