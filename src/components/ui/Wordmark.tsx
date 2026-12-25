/** Optical glass plate with a vermilion seal at the lower-right corner. */
export function SealMark({
  className,
  size,
  accent = '#E5241D'
}: {
  className?: string
  size?: number
  accent?: string
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      className={className}
      aria-hidden
    >
      <rect
        x="2.25"
        y="2.25"
        width="31.5"
        height="31.5"
        fill="currentColor"
        fillOpacity="0.08"
        stroke="currentColor"
        strokeWidth="2.2"
      />
      <rect
        x="5"
        y="5"
        width="26"
        height="26"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="0.9"
      />
      <circle cx="24.2" cy="24.2" r="5.2" fill={accent} />
    </svg>
  )
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={'inline-flex shrink-0 items-center gap-[.58em] leading-none ' + className}>
      <SealMark className="size-[1.24em]" />
      <span className="font-bold tracking-[.165em]">PICSEAL</span>
    </span>
  )
}
