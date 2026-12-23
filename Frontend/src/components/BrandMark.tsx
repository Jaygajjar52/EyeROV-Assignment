export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <span className={`brand-mark ${className}`.trim()} aria-hidden="true">
      <svg viewBox="0 0 40 40" width="36" height="36" fill="none">
        <circle cx="20" cy="20" r="16" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.5" />
        <circle cx="20" cy="20" r="10.5" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1.75" />
        <circle cx="20" cy="20" r="5" stroke="currentColor" strokeWidth="2" />
        <circle cx="20" cy="20" r="1.8" fill="currentColor" />
        <path
          d="M20 2v4M20 34v4M2 20h4M34 20h4"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
