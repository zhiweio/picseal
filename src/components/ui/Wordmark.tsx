/** Four register plates around the open image plane. */
export function SealMark({
  className,
  size,
  accent = 'var(--accent)'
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
      fill="currentColor"
      className={className}
      aria-hidden
    >
      <path d="M0 0H24L14 10H0z M36 0V24L26 14V0z M36 36H12L22 26H36z M0 36V12L10 22V36z" />
      <path d="M13 13H23V23H13Z" fill={accent} />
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
