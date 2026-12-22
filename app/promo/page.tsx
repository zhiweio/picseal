'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { PromoApp } from '@/components/promo/PromoApp'

function PromoQuery() {
  const params = useSearchParams()
  const one = (key: string) => params.get(key) ?? undefined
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

export default function PromoPage() {
  return (
    <Suspense>
      <PromoQuery />
    </Suspense>
  )
}
