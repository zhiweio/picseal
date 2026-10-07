import { PromoApp } from '@/components/promo/PromoApp'

export default async function PromoPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const one = (k: string): string | undefined => {
    const v = sp[k]
    return typeof v === 'string' ? v : undefined
  }
  return (
    <PromoApp
      posterId={one('poster')}
      sceneId={one('scene')}
      aspect={one('aspect') === '9x16' ? '9x16' : '16x9'}
      capture={one('capture') === '1'}
      bare={one('bare') === '1'}
      wmSample={one('sample')}
      wmTemplate={one('tpl')}
    />
  )
}
