'use client'

import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { createContext, useContext, useId, useRef } from 'react'
import { useLocale } from 'next-intl'
import * as Select from '@radix-ui/react-select'
import { motion, useReducedMotion } from 'motion/react'
import { ChevronDown } from 'lucide-react'
import clsx from 'clsx'
import { twMerge } from 'tailwind-merge'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import * as SliderPrimitive from '@radix-ui/react-slider'

const RowLabel = createContext<string | undefined>(undefined)

/** 直角面板：1px 边线 + eyebrow 双语标签 + 粗主规则线 */
export function Panel({
  label,
  labelEn,
  children,
  className,
  action
}: {
  label: string
  labelEn?: string
  children: ReactNode
  className?: string
  action?: ReactNode
}) {
  const locale = useLocale()
  return (
    <section className={clsx('border-b border-line', className)}>
      <header className="rule-heavy flex items-center justify-between px-4 pb-2 pt-4">
        <h3 className="hud-label">
          {label}
          {labelEn && locale === 'zh' ? <span className="text-muted"> / {labelEn}</span> : null}
        </h3>
        {action}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  )
}

type ButtonVariant = 'solid' | 'ghost' | 'line'

export function TermButton({
  variant = 'ghost',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type="button"
      className={twMerge(
        clsx(
          'inline-flex h-8 items-center justify-center gap-1.5 px-3 text-[12px] font-medium transition-[color,background-color,border-color,opacity] enabled:active:opacity-70',
          'disabled:cursor-not-allowed disabled:opacity-40',
          variant === 'solid' && 'bg-ink text-page hover:opacity-85',
          variant === 'ghost' &&
            'border border-line text-ink hover:border-line-strong hover:bg-surface-hi',
          variant === 'line' && 'text-muted hover:text-accent',
          className
        )
      )}
      {...props}
    >
      {children}
    </button>
  )
}

/** 方形拨杆 —— 直角是识别特征 */
export function TermSwitch({
  checked,
  onCheckedChange,
  disabled,
  className,
  ...props
}: SwitchPrimitive.SwitchProps) {
  return (
    <SwitchPrimitive.Root
      aria-label={useContext(RowLabel)}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className={clsx(
        'relative h-4 w-8 shrink-0 border transition-colors',
        checked ? 'border-accent bg-accent' : 'border-line bg-transparent',
        disabled && 'opacity-40',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={clsx(
          'absolute left-0 top-[1px] block h-[12px] w-[12px] transition-transform',
          checked ? 'translate-x-[17px] bg-page' : 'translate-x-[1px] bg-muted'
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export function TermSlider({
  value,
  min,
  max,
  step,
  onValueChange,
  format,
  reset,
  disabled
}: {
  value: number
  min: number
  max: number
  step: number
  onValueChange: (v: number) => void
  reset: number
  format?: (v: number) => string
  disabled?: boolean
}) {
  const label = useContext(RowLabel)
  const readout = format ? format(value) : String(value)
  return (
    <div
      onDoubleClick={() => !disabled && onValueChange(reset)}
      className={clsx('flex items-center gap-3', disabled && 'opacity-40')}
    >
      <SliderPrimitive.Root
        className="relative flex h-6 flex-1 touch-none select-none items-center"
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={([next]) => {
          if (next !== undefined) onValueChange(next)
        }}
        disabled={disabled}
      >
        <SliderPrimitive.Track className="relative h-[1px] w-full grow bg-line">
          <SliderPrimitive.Range className="absolute h-full bg-accent" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={label}
          aria-valuetext={readout}
          onKeyDown={(event) => {
            if (event.key === 'Delete' || event.key === 'Backspace') {
              event.preventDefault()
              onValueChange(reset)
            }
          }}
          className="block h-3 w-1.5 bg-ink hover:bg-accent"
        />
      </SliderPrimitive.Root>
      <span className="w-11 text-right text-[11px] tabular-nums text-muted">{readout}</span>
    </div>
  )
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="shrink-0 text-[12px] text-muted">{label}</span>
      <RowLabel.Provider value={label}>{children}</RowLabel.Provider>
    </div>
  )
}

export function SegmentedControl<T extends string>({
  options,
  value,
  label,
  onChange
}: {
  options: Array<{ value: T; label: string }>
  value: T
  label?: string
  onChange: (v: T) => void
}) {
  const id = useId()
  const row = useContext(RowLabel)
  const group = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  return (
    <div
      ref={group}
      className="flex min-w-0 border border-line"
      role="radiogroup"
      aria-label={label ?? row}
    >
      {options.map((opt, i) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={value === opt.value}
          tabIndex={value === opt.value ? 0 : -1}
          onKeyDown={(event) => {
            const keys: Record<string, number> = {
              ArrowLeft: i - 1,
              ArrowUp: i - 1,
              ArrowRight: i + 1,
              ArrowDown: i + 1,
              Home: 0,
              End: options.length - 1
            }
            const target = keys[event.key]
            if (target === undefined) return
            event.preventDefault()
            event.stopPropagation()
            const index = (target + options.length) % options.length
            const next = options[index]
            if (next) {
              onChange(next.value)
              group.current?.querySelectorAll('button')[index]?.focus()
            }
          }}
          onClick={() => onChange(opt.value)}
          className={clsx(
            'relative isolate flex-1 whitespace-nowrap px-2 py-1 text-[11px] transition-colors focus-visible:z-10',
            i > 0 && 'border-l border-line',
            value === opt.value ? 'text-page' : 'text-muted hover:text-ink'
          )}
        >
          {value === opt.value && (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-0 -z-10 bg-ink"
              layoutId={reduced ? undefined : id}
              transition={{ type: 'spring', stiffness: 760, damping: 54 }}
            />
          )}
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export function StatusDot({ state }: { state: 'idle' | 'ok' | 'work' | 'fail' }) {
  return <span className="status-dot" data-state={state === 'idle' ? undefined : state} />
}

/** 大数字批次统计（50px/300 识别性元素） */
export function BigCount({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-[28px] font-light leading-none tracking-[-1px] tabular-nums">
        {String(value).padStart(3, '0')}
      </span>
      <span className="hud-label">{label}</span>
    </div>
  )
}

/** Values have a prefix so an empty string can explicitly mean “inherit”. */
export function TermSelect({
  value,
  options,
  onChange,
  label,
  disabled,
  className
}: {
  value: string | number
  label: string
  options: ReadonlyArray<{ value: string | number; label: string; group?: string }>
  onChange: (v: string) => void
  disabled?: boolean
  className?: string
}) {
  const groups = new Map<string, (typeof options)[number][]>()
  for (const option of options) {
    const name = option.group ?? ''
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)?.push(option)
  }
  return (
    <Select.Root value={'v:' + value} onValueChange={(v) => onChange(v.slice(2))} disabled={disabled}>
      <Select.Trigger
        aria-label={label}
        className={clsx(
          'flex h-8 min-w-0 items-center justify-between gap-2 border border-line px-2 text-[11px] hover:border-line-strong data-[state=open]:border-accent disabled:opacity-50',
          className
        )}
      >
        <span className="truncate">
          <Select.Value />
        </span>
        <Select.Icon>
          <ChevronDown size={12} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={3}
          collisionPadding={8}
          className="z-[200] max-h-[min(340px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-16px)] overflow-hidden border border-line-strong bg-panel text-ink "
        >
          <Select.Viewport className="py-1">
            {Array.from(groups, ([name, items]) => (
              <Select.Group key={name}>
                {name && <Select.Label className="hud-label block px-3 pt-3 pb-1">{name}</Select.Label>}
                {items.map((o) => (
                  <Select.Item
                    key={o.value}
                    value={'v:' + o.value}
                    className="cursor-pointer border-l-2 border-transparent px-3 py-2 text-xs outline-none data-[highlighted]:bg-surface-hi data-[state=checked]:border-accent data-[state=checked]:text-accent"
                  >
                    <Select.ItemText>{o.label}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.Group>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}

export function SwatchPicker({
  value,
  colors,
  onChange,
  label
}: {
  value: string
  colors: string[]
  onChange: (color: string) => void
  label: string
}) {
  const rgb = value.match(/^rgba?\((\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/i)
  const hex = rgb
    ? '#' +
      rgb
        .slice(1)
        .map((v) => Math.min(Number(v), 255).toString(16).padStart(2, '0'))
        .join('')
    : /^#[a-f\d]{3,4}$/i.test(value)
      ? value.slice(0, 4).replace(/[a-f\d]/gi, '$&$&')
      : /^#[a-f\d]{6}/i.test(value)
        ? value.slice(0, 7)
        : '#000000'
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {colors.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={color}
          aria-pressed={hex.toLowerCase() === color.toLowerCase()}
          className="h-4 w-4 border border-line-strong aria-pressed:outline aria-pressed:outline-offset-1 aria-pressed:outline-accent"
          style={{ backgroundColor: color }}
          onClick={() => onChange(color)}
        />
      ))}
      <label className="relative flex h-7 items-center gap-1.5 border border-line px-1.5 text-[10px] tabular-nums focus-within:border-accent">
        <span className="size-3 border border-line" style={{ backgroundColor: value }} />
        {hex.toUpperCase()}
        <input
          type="color"
          aria-label={label}
          value={hex}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  )
}

export function CornerBrackets({
  size = 16,
  stroke = 1,
  active = false,
  offset = 0,
  className
}: {
  size?: number
  stroke?: number
  active?: boolean
  offset?: number
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={clsx('pointer-events-none absolute', active ? 'text-accent' : 'text-muted', className)}
      style={{ inset: -offset }}
    >
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className="absolute"
          style={{
            width: size,
            height: size,
            borderTopWidth: stroke,
            borderLeftWidth: stroke,
            transform: 'rotate(' + i * 90 + 'deg)',
            top: i < 2 ? 0 : undefined,
            bottom: i >= 2 ? 0 : undefined,
            left: i === 0 || i === 3 ? 0 : undefined,
            right: i === 1 || i === 2 ? 0 : undefined
          }}
        />
      ))}
    </span>
  )
}
