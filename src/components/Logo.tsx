/** Ledgerwell's mark: an L whose foot is a double rule, the accountant's sign for a final, balanced total. */
export function LogoMark({ size = 30, tone = 'brand' }: { size?: number; tone?: 'brand' | 'sage' }) {
  const bg = tone === 'sage' ? '#8fa68e' : '#0e7c6b';
  const fg = tone === 'sage' ? '#141a13' : '#ffffff';
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden focusable="false">
      <rect width="64" height="64" rx="15" fill={bg} />
      <path d="M19 13h7.5v24H46v5.5H19z" fill={fg} />
      <rect x="19" y="46.5" width="27" height="4" fill={fg} />
    </svg>
  );
}
