'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import clsx from 'clsx'
import { ChevronDown, Download, Plus, RotateCcw, Save, Trash2, Upload, X } from 'lucide-react'
import {
  Panel,
  Row,
  SegmentedControl,
  TermButton,
  TermSlider,
  TermSelect,
  SwatchPicker,
  CornerBrackets,
  StatusDot,
  TermSwitch
} from '@/components/ui/primitives'
import { BUILTIN_TEMPLATES } from '@/core/templates/builtin'
import { FONT_FAMILIES, FONT_GROUP_LABELS, getFontFamily } from '@/core/fonts/registry'
import type { FieldSlot, SlotFontStyle, WatermarkTemplate, OutputSettings } from '@/core/types'
import { useSettings, type SavedPreset } from '@/stores/settings'
import { usePhotos, photoDisplayOrder } from '@/stores/photos'
import { getRenderPool } from '@/workers/pool'
import { getResizeKernel } from '@/lib/resize-kernel'
import { useMiniPreviews } from '@/hooks/usePreview'
import { outputName } from '@/core/output-name'
import { saveBlob } from '@/lib/delivery'

const TOKEN_OPTIONS = [
  { value: '$model', key: 'model' },
  { value: '$lens', key: 'lens' },
  { value: '$param', key: 'params' },
  { value: '$datetime', key: 'datetime' },
  { value: '$gps', key: 'gps' },
  { value: '$brand', key: 'logo' },
  { value: '$model    $datetime', key: 'modelDate' }
] as const

function slotToSelect(content: string): string {
  return TOKEN_OPTIONS.some((o) => o.value === content) ? content : '__custom'
}

function SlotSelect({
  code,
  slot,
  onChange
}: {
  code: string
  slot: FieldSlot
  onChange: (next: FieldSlot) => void
}) {
  const t = useTranslations('studio')
  const mode = slotToSelect(slot.content)
  const label =
    code.length === 2 && /^[LR]/.test(code)
      ? t('appearance.advSlot' + code)
      : t('appearance.advRowN', { n: Number(code) })
  return (
    <div data-slot={code} className="flex min-w-0 flex-wrap items-center gap-2 py-1">
      <span className="w-5 text-[10px] tracking-wider text-accent">{code}</span>
      <TermSwitch
        aria-label={label + ' / ' + t('fields.show')}
        checked={slot.enabled}
        onCheckedChange={(v) => onChange({ ...slot, enabled: v })}
      />
      <TermSelect
        label={label}
        value={mode}
        className="flex-1"
        options={[
          ...TOKEN_OPTIONS.map((o) => ({ value: o.value, label: t('fields.' + o.key) })),
          { value: '__custom', label: t('fields.custom') }
        ]}
        onChange={(v) =>
          onChange({
            ...slot,
            content: v === '__custom' ? (slot.content.startsWith('$') ? '' : slot.content) : v
          })
        }
      />
      {mode === '__custom' ? (
        <input
          aria-label={label + ' / ' + t('fields.custom')}
          value={slot.content}
          onChange={(e) => onChange({ ...slot, enabled: slot.enabled, content: e.target.value })}
          placeholder={t('fields.custom')}
          className="h-8 w-full border border-line bg-transparent px-1.5 text-[11px] outline-none focus:border-accent"
        />
      ) : null}
    </div>
  )
}

/** 字体家族选择（分组下拉）；allowInherit 时提供空值选项 = 跟随模板 */
function FontSelect({
  value,
  onChange,
  allowInherit,
  inheritLabel
}: {
  value: string
  onChange: (v: string) => void
  allowInherit?: boolean
  inheritLabel?: string
}) {
  const locale = useLocale()
  const groups = Object.keys(FONT_GROUP_LABELS) as Array<keyof typeof FONT_GROUP_LABELS>
  const t = useTranslations('studio')
  return (
    <TermSelect
      label={t('appearance.font')}
      value={value}
      className="flex-1"
      onChange={onChange}
      options={[
        ...(allowInherit ? [{ value: '', label: inheritLabel ?? t('appearance.advInherit') }] : []),
        ...groups.flatMap((group) =>
          Object.values(FONT_FAMILIES)
            .filter((f) => f.group === group)
            .map((f) => ({
              value: f.id,
              label: f.name,
              group:
                locale === 'zh'
                  ? FONT_GROUP_LABELS[group].zh + ' / ' + FONT_GROUP_LABELS[group].en
                  : FONT_GROUP_LABELS[group].en
            }))
        )
      ]}
    />
  )
}

/* ───────────────── 高级字体设置（逐槽位覆写，默认折叠） ───────────────── */

/** 槽位入口：字段路径随布局不同，由调用方闭包绑定读写 */
interface SlotEntry {
  key: string
  label: string
  slot: FieldSlot
  setSlot: (next: FieldSlot) => void
}

const ADV_PRESET_COLORS = ['#FFFFFF', '#111111', '#F5F0E6', '#9C9C9C', '#E88D34', '#E3001B']

const ADV_WEIGHT_KEYS: Record<number, string> = {
  300: 'advW300',
  400: 'advW400',
  500: 'advW500',
  600: 'advW600',
  700: 'advW700',
  800: 'advW800'
}

const hasStyleOverride = (style?: SlotFontStyle): boolean => !!style && Object.keys(style).length > 0

function SlotStyleBlock({ entry, template }: { entry: SlotEntry; template: WatermarkTemplate }) {
  const t = useTranslations('studio')
  const style = entry.slot.style
  const overridden = hasStyleOverride(style)
  // 字重选项跟随生效家族（覆写家族或模板全局家族）
  const effDef = getFontFamily(style?.font || template.typography.font)
  const weightLabel = (w: number): string => {
    const key = ADV_WEIGHT_KEYS[w]
    return key ? t(`appearance.${key}`) : String(w)
  }

  const patchStyle = (patch: Partial<SlotFontStyle>) => {
    const next: SlotFontStyle = { ...style, ...patch }
    ;(Object.keys(next) as Array<keyof SlotFontStyle>).forEach((k) => {
      if (next[k] === undefined) delete next[k]
    })
    entry.setSlot({ ...entry.slot, style: Object.keys(next).length > 0 ? next : undefined })
  }

  return (
    <div className="border-b border-line/60 py-1.5 last:border-b-0">
      <div className="flex items-center justify-between pb-0.5">
        <span className="flex items-center gap-1.5">
          <span className={clsx('h-1.5 w-1.5', overridden ? 'bg-accent' : 'bg-line')} />
          <span className="hud-label text-[9px]">{entry.label}</span>
        </span>
        {overridden ? (
          <button
            type="button"
            aria-label={t('appearance.advClear')}
            title={t('appearance.advClear')}
            onClick={() => entry.setSlot({ ...entry.slot, style: undefined })}
            className="p-0.5 text-muted transition-colors hover:text-accent"
          >
            <X size={10} />
          </button>
        ) : null}
      </div>
      <Row label={t('appearance.advFont')}>
        <FontSelect
          value={style?.font ?? ''}
          allowInherit
          inheritLabel={t('appearance.advInherit')}
          onChange={(v) => {
            // 切换家族后字重覆写若不被新家族支持则一并清除
            const def = getFontFamily(v || template.typography.font)
            const w = style?.weight
            patchStyle({
              font: v || undefined,
              weight: w !== undefined && def.weights.includes(w) ? w : undefined
            })
          }}
        />
      </Row>
      <Row label={t('appearance.advSize')}>
        <div className="w-32">
          <TermSlider
            reset={1}
            value={style?.scale ?? 1}
            min={0.5}
            max={2}
            step={0.05}
            onValueChange={(v) => patchStyle({ scale: v === 1 ? undefined : v })}
            format={(v) => `${Math.round(v * 100)}%`}
          />
        </div>
      </Row>
      <Row label={t('appearance.advWeight')}>
        <TermSelect
          label={t('appearance.advWeight')}
          value={style?.weight ?? ''}
          className="w-36"
          options={[
            { value: '', label: t('appearance.advInherit') },
            ...effDef.weights.map((w) => ({ value: w, label: weightLabel(w) }))
          ]}
          onChange={(v) => patchStyle({ weight: v ? Number(v) : undefined })}
        />
      </Row>
      <Row label={t('appearance.advItalic')}>
        <TermSwitch
          checked={style?.italic ?? false}
          onCheckedChange={(v) => patchStyle({ italic: v || undefined })}
        />
      </Row>
      <Row label={t('appearance.advColor')}>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={t('appearance.advInherit')}
            title={t('appearance.advInherit')}
            onClick={() => patchStyle({ color: undefined })}
            className={clsx(
              'relative h-4 w-4 overflow-hidden border',
              !style?.color ? 'border-accent' : 'border-line'
            )}
          >
            <span className="absolute left-1/2 top-1/2 h-[1px] w-[22px] -translate-x-1/2 -translate-y-1/2 rotate-45 bg-line" />
          </button>
          <SwatchPicker
            colors={ADV_PRESET_COLORS}
            value={style?.color ?? '#000000'}
            label={t('appearance.advCustom')}
            onChange={(color) => patchStyle({ color })}
          />
        </div>
      </Row>
    </div>
  )
}

/** 高级字体区块：按布局暴露当前模板的文字槽位，逐槽位覆写字体/字号/字重/斜体/颜色 */
function AdvancedFontSection() {
  const t = useTranslations('studio')
  const template = useSettings((s) => s.template)
  const update = useSettings((s) => s.update)
  const [open, setOpen] = useState(false)

  // 居中标识布局不渲染文字，无槽位可设置
  if (template.layout === 'center-logo') return null

  const bannerActive =
    template.layout === 'banner' || (template.layout === 'card' && template.canvas.mount !== 'blur')
  const blurActive = template.layout === 'card' && template.canvas.mount === 'blur'

  const entries: SlotEntry[] = []
  if (bannerActive) {
    entries.push(
      {
        key: 'lt',
        label: t('appearance.advSlotLT'),
        slot: template.banner.leftTop,
        setSlot: (s) => update((d) => void (d.banner.leftTop = s))
      },
      {
        key: 'lb',
        label: t('appearance.advSlotLB'),
        slot: template.banner.leftBottom,
        setSlot: (s) => update((d) => void (d.banner.leftBottom = s))
      },
      {
        key: 'rt',
        label: t('appearance.advSlotRT'),
        slot: template.banner.rightTop,
        setSlot: (s) => update((d) => void (d.banner.rightTop = s))
      },
      {
        key: 'rb',
        label: t('appearance.advSlotRB'),
        slot: template.banner.rightBottom,
        setSlot: (s) => update((d) => void (d.banner.rightBottom = s))
      }
    )
  } else if (blurActive) {
    entries.push(
      {
        key: 'title',
        label: t('appearance.advModel'),
        slot: template.center.title,
        setSlot: (s) => update((d) => void (d.center.title = s))
      },
      {
        key: 'caption',
        label: t('appearance.advParams'),
        slot: template.center.caption,
        setSlot: (s) => update((d) => void (d.center.caption = s))
      }
    )
  } else {
    template.corner.lines.forEach((slot, i) => {
      entries.push({
        key: `line-${i}`,
        label: t('appearance.advRowN', { n: i + 1 }),
        slot,
        setSlot: (s) => update((d) => void (d.corner.lines[i] = s))
      })
    })
  }

  const overrideCount = entries.filter((e) => hasStyleOverride(e.slot.style)).length

  // 还原默认 = 清除全部槽位的高级覆写（横幅四槽位 + 角标行 + 居中标题/说明），全局设置不动
  const resetAll = () =>
    update((d) => {
      d.banner.leftTop.style = undefined
      d.banner.leftBottom.style = undefined
      d.banner.rightTop.style = undefined
      d.banner.rightBottom.style = undefined
      d.corner.lines.forEach((l) => {
        l.style = undefined
      })
      d.center.title.style = undefined
      d.center.caption.style = undefined
    })

  return (
    <div className="mt-1 border border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-2.5 py-2 text-left transition-colors hover:bg-ink/5"
      >
        <span className="hud-label text-[9px]">
          {t('appearance.advTitle')}
          <span className="text-ink/60"> / {t('appearance.advTitleEn')}</span>
        </span>
        <span className="flex items-center gap-2">
          {overrideCount > 0 ? (
            <span className="text-[9px] tabular-nums text-accent">{overrideCount}</span>
          ) : null}
          <ChevronDown
            size={12}
            className={clsx('text-muted transition-transform duration-200', open && 'rotate-180')}
          />
        </span>
      </button>
      {open ? (
        <div className="border-t border-line px-2.5 pb-2.5 pt-1.5">
          <p className="pb-1 text-[10px] leading-relaxed text-muted/80">{t('appearance.advHint')}</p>
          {entries.map((entry) => (
            <SlotStyleBlock key={entry.key} entry={entry} template={template} />
          ))}
          <TermButton
            variant="line"
            className="mt-2 w-full justify-center"
            onClick={resetAll}
            disabled={overrideCount === 0}
          >
            <RotateCcw size={11} /> {t('appearance.advReset')}
          </TermButton>
        </div>
      ) : null}
    </div>
  )
}

/** 输出模板列表：内置 8 款 + 自定义预设，带当前照片实时小样 */
function TemplatePanel() {
  const t = useTranslations('studio')
  const tr = useTranslations()
  const templateId = useSettings((s) => s.templateId)
  const template = useSettings((s) => s.template)
  const useTemplate = useSettings((s) => s.useTemplate)
  const presets = useSettings((s) => s.presets)
  const items = usePhotos((s) => s.items)
  const sampleId = usePhotos((s) => s.sampleId)
  const sortMode = usePhotos((s) => s.sortMode)
  const photo = items.find((item) => item.id === sampleId) ?? items[0]
  const proofs = useMemo(
    () =>
      photo
        ? [
            ...BUILTIN_TEMPLATES.map((b) => ({ id: b.id, photo, template: b })),
            ...presets.map((p) => ({ id: p.id, photo, template: p.template }))
          ]
        : [],
    [photo, presets]
  )
  const minis = useMiniPreviews(proofs)
  const edited = templateId === ''

  return (
    <Panel
      label={t('template.label')}
      labelEn={t('template.labelEn')}
      action={
        photo && (
          <span title={t('openReference') + ' / ' + photo.name} className="hud-label text-[9px]">
            REF {String(photoDisplayOrder({ items, sortMode }).indexOf(photo) + 1).padStart(3, '0')}
          </span>
        )
      }
    >
      <ul className="grid grid-cols-2 gap-2">
        {BUILTIN_TEMPLATES.map((builtin) => (
          <TemplateRow
            key={builtin.id}
            id={builtin.id}
            name={tr(`templates.${builtin.id}.name`)}
            nameEn={tr(`templates.${builtin.id}.nameEn`)}
            thumb={minis[builtin.id]}
            active={templateId === builtin.id}
            onClick={() => {
              useTemplate(builtin.id)
            }}
          />
        ))}
        {presets.length > 0 ? (
          <li className="col-span-2 pb-1 pt-2">
            <span className="hud-label text-[9px]">{t('preset.custom')}</span>
          </li>
        ) : null}
        {presets.map((preset: SavedPreset) => (
          <TemplateRow
            key={preset.id}
            id={preset.id}
            name={preset.name}
            nameEn="PRESET"
            thumb={minis[preset.id]}
            active={templateId === preset.id}
            onClick={() => {
              useTemplate(preset.id)
            }}
          />
        ))}
      </ul>
      {edited ? (
        <p className="mt-2 border-l-2 border-accent pl-2 text-[10px] text-muted">
          {t('preset.custom')} / {template.id}
        </p>
      ) : null}
    </Panel>
  )
}

function TemplateRow({
  id,
  name,
  nameEn,
  thumb,
  active,
  onClick
}: {
  id: string
  name: string
  nameEn: string
  thumb?: string
  active: boolean
  onClick: () => void
}) {
  const number = BUILTIN_TEMPLATES.findIndex((p) => p.id === id) + 1
  return (
    <li className="min-w-0">
      <button
        data-template-id={id}
        aria-pressed={active}
        type="button"
        title={nameEn}
        onClick={onClick}
        className="group relative block w-full border border-line bg-stage p-1.5 transition-colors hover:border-line-strong aria-pressed:border-accent aria-pressed:bg-surface-hi"
      >
        <div className="preset-window">
          {thumb === '' ? (
            <StatusDot state="fail" />
          ) : thumb ? (
            <img className="h-full w-full object-contain" alt="" src={thumb} />
          ) : (
            <StatusDot state="work" />
          )}
        </div>
        <span className="mt-1.5 flex items-center gap-2 text-[11px]">
          <span className="text-[9px] tabular-nums text-muted">{number ? '0' + number : 'P'}</span>
          <span className="truncate">{name}</span>
        </span>
        {active && <CornerBrackets size={6} stroke={2} active offset={1} />}
      </button>
    </li>
  )
}

function SlotMap({ template: m }: { template: WatermarkTemplate }) {
  const t = useTranslations('studio')
  const banner = m.layout === 'banner' || (m.layout === 'card' && m.canvas.mount !== 'blur')
  const slots = banner
    ? [m.banner.leftTop, m.banner.rightTop, m.banner.leftBottom, m.banner.rightBottom]
    : m.layout === 'corner'
      ? m.corner.lines
      : m.layout === 'center-logo'
        ? [{ content: '$brand', enabled: true }]
        : [m.center.title, m.center.caption]
  return (
    <div className="mb-3 border border-line" data-map>
      <div className="flex justify-between bg-stage px-2 py-2 text-[10px] tracking-wider text-muted">
        {t('slots')}
        <span>{m.layout.toUpperCase()}</span>
      </div>
      <div className={clsx('grid gap-px bg-line', banner && 'grid-cols-2')}>
        {slots.map((slot, i) => {
          const token = TOKEN_OPTIONS.find((o) => o.value === slot.content)
          const code = banner ? ['LT', 'RT', 'LB', 'RB'][i] : String(i + 1).padStart(2, '0')
          return (
            <button
              type="button"
              key={i}
              disabled={m.layout === 'center-logo'}
              onClick={(event) => {
                event.currentTarget
                  .closest('section')
                  ?.querySelector<HTMLElement>('[data-slot="' + code + '"] [role=combobox]')
                  ?.focus()
              }}
              className={clsx(
                'truncate bg-surface px-2 py-2 text-left text-[10px] enabled:hover:bg-surface-hi',
                slot.enabled ? 'text-ink' : 'text-muted line-through'
              )}
            >
              <span className="mr-2 text-accent">{code}</span>
              {token ? t('fields.' + token.key) : slot.content || t('fields.custom')}
            </button>
          )
        })}
        {banner && (
          <div className="col-span-2 bg-surface px-2 py-1 text-center text-[10px] tracking-widest text-muted">
            LOGO / {m.banner.logo.enabled ? m.banner.logo.position.toUpperCase() : 'OFF'}
          </div>
        )}
      </div>
    </div>
  )
}

/** 字段面板：按布局族暴露对应槽位 */
function FieldsPanel() {
  const t = useTranslations('studio')
  const template = useSettings((s) => s.template)
  const update = useSettings((s) => s.update)

  return (
    <Panel label={t('fields.label')} labelEn={t('fields.labelEn')}>
      <SlotMap template={template} />
      <Row label={t('fields.missing')}>
        <SegmentedControl
          options={[
            { value: 'dash', label: t('fields.missingDash') },
            { value: 'hide', label: t('fields.missingHide') }
          ]}
          value={template.fieldPolicy ?? 'hide'}
          onChange={(v) => update((d) => void (d.fieldPolicy = v as 'dash' | 'hide'))}
        />
      </Row>
      {template.layout === 'banner' ||
      (template.layout === 'card' && template.canvas.mount !== 'blur') ? (
        <>
          <SlotSelect
            code="LT"
            slot={template.banner.leftTop}
            onChange={(s) => update((d) => void (d.banner.leftTop = s))}
          />
          <SlotSelect
            code="LB"
            slot={template.banner.leftBottom}
            onChange={(s) => update((d) => void (d.banner.leftBottom = s))}
          />
          <SlotSelect
            code="RT"
            slot={template.banner.rightTop}
            onChange={(s) => update((d) => void (d.banner.rightTop = s))}
          />
          <SlotSelect
            code="RB"
            slot={template.banner.rightBottom}
            onChange={(s) => update((d) => void (d.banner.rightBottom = s))}
          />
          <Row label={t('fields.logo')}>
            <div className="flex items-center gap-2">
              <TermSelect
                label={t('fields.logo')}
                value={template.banner.logo.position}
                disabled={!template.banner.logo.enabled}
                options={[
                  { value: 'left', label: 'L' },
                  { value: 'right', label: 'R' }
                ]}
                onChange={(v) =>
                  update((d) => {
                    d.banner.logo.position = v === 'left' ? 'left' : 'right'
                  })
                }
              />
              <TermSwitch
                checked={template.banner.logo.enabled}
                onCheckedChange={(v) => update((d) => void (d.banner.logo.enabled = v))}
              />
            </div>
          </Row>
        </>
      ) : null}

      {template.layout === 'card' && template.canvas.mount === 'blur' ? (
        <>
          <SlotSelect
            code="01"
            slot={template.center.title}
            onChange={(s) => update((d) => void (d.center.title = s))}
          />
          <SlotSelect
            code="02"
            slot={template.center.caption}
            onChange={(s) => update((d) => void (d.center.caption = s))}
          />
        </>
      ) : null}

      {template.layout === 'corner'
        ? template.corner.lines.map((line, i) => (
            <SlotSelect
              key={i}
              code={String(i + 1).padStart(2, '0')}
              slot={line}
              onChange={(s) => update((d) => void (d.corner.lines[i] = s))}
            />
          ))
        : null}
    </Panel>
  )
}

const ASPECT_OPTIONS = [
  { value: '', label: '' },
  { value: '4:5', label: '4:5' },
  { value: '3:4', label: '3:4' },
  { value: '1:1', label: '1:1' },
  { value: '16:9', label: '16:9' },
  { value: '2.35:1', label: '2.35:1' }
] as const

function AppearancePanel() {
  const defaults = useSettings(
    (s) => BUILTIN_TEMPLATES.find((b) => b.id === s.template.id) ?? s.template
  )
  const t = useTranslations('studio')
  const template = useSettings((s) => s.template)
  const update = useSettings((s) => s.update)

  return (
    <Panel label={t('appearance.label')} labelEn={t('appearance.labelEn')}>
      <Row label={t('appearance.font')}>
        <FontSelect
          value={template.typography.font}
          onChange={(v) => update((d) => void (d.typography.font = v))}
        />
      </Row>
      <Row label={t('appearance.scale')}>
        <div className="w-36">
          <TermSlider
            reset={defaults.typography.scale}
            value={template.typography.scale}
            min={0.6}
            max={1.4}
            step={0.05}
            onValueChange={(v) => update((d) => void (d.typography.scale = v))}
            format={(v) => `${Math.round(v * 100)}%`}
          />
        </div>
      </Row>

      <AdvancedFontSection />

      {template.layout === 'banner' ||
      (template.layout === 'card' && template.canvas.mount !== 'blur') ? (
        <Row label={t('appearance.bannerHeight')}>
          <div className="w-36">
            <TermSlider
              reset={defaults.banner.heightRatio}
              value={template.banner.heightRatio}
              min={0.05}
              max={0.16}
              step={0.005}
              onValueChange={(v) => update((d) => void (d.banner.heightRatio = v))}
              format={(v) => `${(v * 100).toFixed(1)}%`}
            />
          </div>
        </Row>
      ) : null}

      {template.layout === 'banner' ||
      (template.layout === 'card' && template.canvas.mount !== 'blur') ? (
        <>
          <Row label={t('appearance.rightAlign')}>
            <SegmentedControl
              options={[
                { value: 'near', label: t('appearance.rightAlignNear') },
                { value: 'far', label: t('appearance.rightAlignFar') }
              ]}
              value={template.banner.rightAlign}
              onChange={(v) => update((d) => void (d.banner.rightAlign = v))}
            />
          </Row>
          <Row label={t('appearance.bannerColor')}>
            <SwatchPicker
              label={t('appearance.bannerColor')}
              colors={['#ffffff', '#111111', '#f5f0e6', '#101721']}
              value={template.banner.bgColor}
              onChange={(color) =>
                update((d) => {
                  d.banner.bgColor = color
                  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
                  const dark = r! * 0.299 + g! * 0.587 + b! * 0.114 < 140
                  d.banner.textColor = dark ? '#f3f0e9' : '#111111'
                  d.banner.subColor = dark ? '#c6ced6' : '#242424'
                })
              }
            />
          </Row>
        </>
      ) : null}

      {template.layout === 'card' ? (
        <>
          <Row label={t('appearance.margin')}>
            <div className="w-36">
              <TermSlider
                reset={defaults.canvas.margin}
                value={template.canvas.mount === 'blur' ? 0 : template.canvas.margin}
                min={0}
                max={0.1}
                step={0.004}
                disabled={template.canvas.mount === 'blur'}
                onValueChange={(v) => update((d) => void (d.canvas.margin = v))}
                format={(v) => `${(v * 100).toFixed(1)}%`}
              />
            </div>
          </Row>
          <Row label={t('appearance.cornerRadius')}>
            <div className="w-36">
              <TermSlider
                reset={defaults.canvas.cornerRadius}
                value={template.canvas.cornerRadius}
                min={0}
                max={0.05}
                step={0.002}
                onValueChange={(v) => update((d) => void (d.canvas.cornerRadius = v))}
                format={(v) => `${(v * 100).toFixed(1)}%`}
              />
            </div>
          </Row>
          <Row label={t('appearance.shadow')}>
            <TermSwitch
              checked={template.canvas.shadow}
              onCheckedChange={(v) => update((d) => void (d.canvas.shadow = v))}
            />
          </Row>
        </>
      ) : null}

      {template.layout === 'corner' ? (
        <>
          <Row label={t('appearance.inkSize')}>
            <div className="w-36">
              <TermSlider
                reset={defaults.corner.sizeRatio}
                value={template.corner.sizeRatio}
                min={0.008}
                max={0.05}
                step={0.002}
                onValueChange={(v) => update((d) => void (d.corner.sizeRatio = v))}
                format={(v) => `${(v * 100).toFixed(1)}%`}
              />
            </div>
          </Row>
        </>
      ) : null}

      {/* 装裱底色：仅在有实际补边/装裱时可生效（扁平横幅的底色走"横幅底色"） */}
      {template.canvas.mount !== 'none' || template.canvas.aspectRatio ? (
        <Row label={t('appearance.canvasColor')}>
          <SwatchPicker
            label={t('appearance.canvasColor')}
            colors={['#ffffff', '#111111', '#f5f0e6', '#101721']}
            value={template.canvas.mountColor}
            onChange={(color) =>
              update((d) => {
                d.canvas.mountColor = color
              })
            }
          />
        </Row>
      ) : null}

      <Row label={t('appearance.aspectRatio')}>
        <TermSelect
          label={t('appearance.aspectRatio')}
          value={template.canvas.aspectRatio ?? ''}
          options={ASPECT_OPTIONS.map((o) =>
            o.value ? o : { value: '', label: t('appearance.aspectOriginal') }
          )}
          onChange={(v) =>
            update((d) => {
              d.canvas.aspectRatio = v || null
            })
          }
        />
      </Row>
    </Panel>
  )
}

function PresetPanel() {
  const t = useTranslations('studio')
  const template = useSettings((s) => s.template)
  const presets = useSettings((s) => s.presets)
  const savePreset = useSettings((s) => s.savePreset)
  const deletePreset = useSettings((s) => s.deletePreset)
  const importPresetJson = useSettings((s) => s.importPresetJson)
  const exportPresetJson = useSettings((s) => s.exportPresetJson)
  const [name, setName] = useState('')
  const [invalid, setInvalid] = useState(false)

  const fileRef = useRef<HTMLInputElement>(null) as React.RefObject<HTMLInputElement>

  return (
    <Panel label={t('preset.label')} labelEn={t('preset.labelEn')}>
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label={t('preset.namePlaceholder')}
          placeholder={t('preset.namePlaceholder')}
          className="h-7 min-w-0 flex-1 border border-line bg-transparent px-2 text-[11px] outline-none focus:border-accent"
        />
        <TermButton
          variant="ghost"
          onClick={() => {
            if (!name.trim()) return
            useSettings.getState().replaceFromPreset(savePreset(name))
            setName('')
          }}
          disabled={!name.trim()}
        >
          <Save size={12} /> {t('preset.save')}
        </TermButton>
      </div>

      {presets.length > 0 ? (
        <ul className="mt-2 flex flex-col">
          {presets.map((preset) => (
            <li key={preset.id} className="flex items-center justify-between py-1 text-[11px]">
              <span className="truncate text-muted">{preset.name}</span>
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={t('preset.export')}
                  className="p-1 text-muted hover:text-accent"
                  onClick={() =>
                    saveBlob(
                      new Blob([exportPresetJson(preset)], { type: 'application/json' }),
                      `${preset.name}.picseal.json`
                    )
                  }
                >
                  <Upload size={11} />
                </button>
                <button
                  type="button"
                  aria-label={t('preset.delete')}
                  className="p-1 text-muted hover:text-accent"
                  onClick={() => deletePreset(preset.id)}
                >
                  <Trash2 size={11} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0]
          if (!file) return
          try {
            useSettings.getState().replaceFromPreset(importPresetJson(await file.text()))
            setInvalid(false)
          } catch {
            setInvalid(true)
          }
          e.target.value = ''
        }}
      />
      <TermButton variant="line" className="mt-2" onClick={() => fileRef.current?.click()}>
        <Plus size={11} /> {t('preset.import')}
      </TermButton>
      {invalid && (
        <p className="mt-1 text-xs text-danger" role="alert">
          {t('preset.invalid')}
        </p>
      )}
    </Panel>
  )
}

function ExportPanel() {
  const t = useTranslations('studio')
  const { output, updateOutput } = useSettings()
  const state = usePhotos()
  const { currentId } = state
  const items = photoDisplayOrder(state)
  const index = items.findIndex((p) => p.id === currentId)
  const photo = items[index]
  return (
    <Panel label={t('export.label')} labelEn={t('export.labelEn')}>
      <Row label={t('export.format')}>
        <SegmentedControl
          options={[
            { value: 'jpeg', label: 'JPG' },
            { value: 'png', label: 'PNG' },
            { value: 'webp', label: 'WEBP' }
          ]}
          value={output.format}
          onChange={(v) => updateOutput({ format: v })}
        />
      </Row>

      {output.format !== 'png' ? (
        <Row label={t('export.quality')}>
          <div className="w-36">
            <TermSlider
              reset={0.96}
              value={output.quality}
              min={0.5}
              max={1}
              step={0.01}
              onValueChange={(v) => updateOutput({ quality: v })}
              format={(v) => `${Math.round(v * 100)}`}
            />
          </div>
        </Row>
      ) : null}

      <Row label={t('export.longEdge')}>
        <SegmentedControl
          options={[
            { value: '0', label: t('export.longEdgeOriginal') },
            { value: '3840', label: '4K' },
            { value: '2560', label: '2K' },
            { value: '1920', label: '1080' }
          ]}
          value={String(output.longEdge)}
          onChange={(v) => updateOutput({ longEdge: Number(v) })}
        />
      </Row>

      <Row label={t('export.keepExif')}>
        <TermSwitch checked={output.keepExif} onCheckedChange={(v) => updateOutput({ keepExif: v })} />
      </Row>

      <Row label={t('export.naming')}>
        <TermSelect
          label={t('export.naming')}
          className="min-w-40"
          options={[
            { value: 'original', label: t('export.namingOriginal') },
            { value: 'datetime', label: t('export.namingDate') },
            { value: 'index', label: t('export.namingIndex') },
            { value: 'sequence', label: t('export.namingSequence') }
          ]}
          value={output.naming}
          onChange={(v) => updateOutput({ naming: v as OutputSettings['naming'] })}
        />
      </Row>

      {photo && (
        <div className="mt-4 border border-line bg-stage p-3">
          <div className="hud-label">OUTPUT / {output.format}</div>
          <p className="mt-2 break-all text-xs tabular-nums">
            {outputName(photo.file, photo.meta ?? {}, output, index)}
          </p>
        </div>
      )}
    </Panel>
  )
}

export function ControlColumn({ onOpenBatch, blocked }: { onOpenBatch: () => void; blocked: boolean }) {
  const t = useTranslations('studio')
  const locale = useLocale()
  const [tab, setTab] = useState('preset')
  const template = useSettings((s) => s.template)
  const output = useSettings((s) => s.output)
  const { items, currentId } = usePhotos()
  const photo = items.find((p) => p.id === currentId)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const downloadCurrent = async () => {
    if (!photo || photo.metaStatus === 'pending' || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await getRenderPool().run({
        kind: 'export',
        photoId: photo.id,
        file: photo.file,
        meta: photo.meta ?? {},
        template,
        settings: output,
        sourceType: photo.sourceType ?? 'jpeg',
        index: photoDisplayOrder(usePhotos.getState()).indexOf(photo),
        resizeKernel: getResizeKernel()
      })
      if (res.ok && res.kind === 'export') {
        saveBlob(res.blob, res.filename)
        if (res.exifFailed) setError(t('queue.missingExif'))
      } else setError(t('saveError'))
    } catch {
      setError(t('saveError'))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        blocked ||
        e.defaultPrevented ||
        (e.target as HTMLElement)?.closest(
          'input,textarea,select,[contenteditable],[role=combobox],[role=listbox],[role=slider]'
        )
      )
        return
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 's' || e.key === 'Enter') {
          e.preventDefault()
          if (!e.repeat) {
            if (e.key === 'Enter') onOpenBatch()
            else void downloadCurrent()
          }
        }
      } else if (!e.altKey && /^[1-8]$/.test(e.key)) {
        const builtin = BUILTIN_TEMPLATES[Number(e.key) - 1]
        if (builtin) useSettings.getState().useTemplate(builtin.id)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <aside className="console flex w-[340px] shrink-0 flex-col border-l border-line">
      <div className="console-tabs shrink-0">
        <SegmentedControl
          label={t('controls')}
          value={tab}
          onChange={setTab}
          options={['preset', 'design', 'output'].map((value, i) => ({
            value,
            label:
              '0' +
              (i + 1) +
              ' ' +
              (locale === 'zh' ? t('tabs.' + value) + ' ' : '') +
              value.toUpperCase()
          }))}
        />
      </div>
      <div key={tab} className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'preset' ? (
          <>
            <TemplatePanel />
            <PresetPanel />
          </>
        ) : tab === 'design' ? (
          <>
            <FieldsPanel />
            <AppearancePanel />
          </>
        ) : (
          <ExportPanel />
        )}
      </div>
      <div className="delivery grid shrink-0 gap-2 border-t border-line bg-panel p-3">
        {error && (
          <span role="alert" className="text-xs text-danger">
            {error}
          </span>
        )}
        <TermButton
          variant="ghost"
          onClick={() => void downloadCurrent()}
          disabled={!photo || busy || photo.metaStatus === 'pending'}
        >
          {busy ? <StatusDot state="work" /> : <Download size={13} />} {t('export.downloadThis')}{' '}
          <kbd className="ml-auto text-[10px]">⌘S</kbd>
        </TermButton>
        <TermButton variant="solid" onClick={onOpenBatch}>
          <span>{t('export.batchRun', { count: items.length })}</span>
          <kbd className="ml-auto text-[10px]">⌘↵</kbd>
        </TermButton>
      </div>
    </aside>
  )
}

export type { WatermarkTemplate }
