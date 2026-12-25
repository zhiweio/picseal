import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import sharp from 'sharp'
import { SealMark } from '@/components/ui/Wordmark'

export const dynamic = 'force-static'

export async function GET(): Promise<ImageResponse> {
  // Prepare the optical plate once at build time. All inputs ship with the project.
  const [font, optic] = await Promise.all([
    readFile(
      path.join(process.cwd(), 'node_modules/@fontsource/archivo/files/archivo-latin-700-normal.woff')
    ),
    sharp(path.join(process.cwd(), 'public/assets/objective-50-v2.webp')).resize(768).png().toBuffer()
  ])

  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        position: 'relative',
        background: 'linear-gradient(115deg, #07111f 24%, #1d3047 88%)',
        padding: 64,
        fontFamily: 'Archivo',
        fontWeight: 700,
        color: '#e9eef2'
      }}
    >
      <img
        src={`data:image/png;base64,${optic.toString('base64')}`}
        width="768"
        height="576"
        alt=""
        style={{ position: 'absolute', right: -8, top: 25 }}
      />
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <SealMark size={60} accent="#E5241D" />
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 78, letterSpacing: 10 }}>PICSEAL</span>
          <span style={{ fontSize: 21, letterSpacing: 6, color: '#edb779' }}>PHOTO ARCHIVE</span>
        </div>
        <span style={{ fontSize: 15, letterSpacing: 3, color: '#becbd7' }}>
          EXIF / CAMERA WATERMARKS / LOCAL
        </span>
      </div>
    </div>,
    { width: 1200, height: 630, fonts: [{ name: 'Archivo', weight: 700, data: font }] }
  )
}
