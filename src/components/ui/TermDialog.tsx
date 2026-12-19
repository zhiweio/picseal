'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'

/** Native modal focus containment, inert background and focus restoration. Mount only while open. */
export function TermDialog({
  label,
  onClose,
  className,
  children
}: {
  label: string
  onClose: () => void
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={twMerge(
        'term-dialog m-auto max-h-[94dvh] max-w-[95vw] border border-line bg-page text-ink',
        className
      )}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const r = event.currentTarget.getBoundingClientRect()
        if (
          event.clientX < r.left ||
          event.clientX > r.right ||
          event.clientY < r.top ||
          event.clientY > r.bottom
        )
          onClose()
      }}
    >
      {children}
    </dialog>
  )
}
