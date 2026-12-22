import { describe, expect, it } from 'vitest'
import {
  camera, checkCollection, clean, credits, knownAuthor, licenseInfo, publicDomain, rejectedSubject
} from './selection.mjs'

const original = {
  Make: 'NIKON CORPORATION', Model: 'NIKON Z 8', LensModel: 'NIKKOR Z 24-70mm f/2.8 S',
  FocalLength: '35/1', FNumber: '56/10', ExposureTime: '1/250', ISO: 100,
  DateTimeOriginal: '2024:02:29 10:45:32'
}

describe('sample admission', () => {
  it.each(Object.keys(original))('requires %s', key => {
    expect(camera({ ...original, [key]: undefined })).toBeUndefined()
  })

  it('accepts original rationals, ISO aliases and zero padding only', () => {
    expect(camera(original)).toMatchObject({ brand: 'nikon', FocalLength: 35, FNumber: 5.6, ExposureTime: 0.004 })
    expect(camera({ ...original, ISO: undefined, ISOSpeedRatings: '250' })?.ISO).toBe(250)
    expect(camera({ ...original, ISO: new Uint16Array([200, 0]) })?.ISO).toBe(200)
    expect(camera({ ...original, ISO: [100, 200] })).toBeUndefined()
  })

  it.each([
    { Make: 'Unknown' }, { Make: 'Unrecognized Camera' }, { Model: 'Nikon' },
    { LensModel: 'Unknown' }, { LensModel: '24-70�' }, { LensModel: '0.0 mm' },
    { ExposureTime: '1/0' }, { FocalLength: 0 }, { FNumber: NaN }, { ISO: 65535 },
    { DateTimeOriginal: '2023:02:29 12:00:00' }, { DateTimeOriginal: '0000:00:00 00:00:00' }
  ])('rejects malformed metadata %o', fields => {
    expect(camera({ ...original, ...fields })).toBeUndefined()
  })

  it('only fills a fixed lens when make, body and focal length agree', () => {
    const gr = { ...original, Make: 'RICOH', Model: 'RICOH GR III', FocalLength: 18.3, LensModel: undefined }
    expect(camera(gr)).toMatchObject({ brand: 'ricoh', LensModel: 'GR LENS 18.3mm F2.8' })
    expect(camera({ ...gr, Model: 'RICOH GR IIIx' })).toBeUndefined()
    expect(camera({ ...gr, Model: 'PENTAX K-1' })).toBeUndefined()
    expect(camera({ ...gr, Make: original.Make })).toBeUndefined()
    expect(camera({ ...gr, FocalLength: 28 })).toBeUndefined()
  })

  it('examines every title, category and description without rejecting street photography', () => {
    for (const term of 'museum painting reproduction plaque Grave funeral screenshot scan document map diagram logo specimen coin stamp'.split(' ')) {
      expect(rejectedSubject('Hills', 'Landscape', '<b>Photo_of_a_' + term + '</b>')).toBe(true)
    }
    expect(rejectedSubject('Streets of Hamburg', 'dusk', 'Long exposure')).toBe(false)
  })

  it('blocks ambiguous licenses and placeholder attributions', () => {
    expect(knownAuthor('Public Domain')).toBe(false)
    expect(knownAuthor('Unknown')).toBe(false)
    expect(licenseInfo('Public Domain')?.url).toBe(publicDomain)
    expect(licenseInfo('Public Domain', 'https://example.com')).toBeUndefined()
    expect(licenseInfo('CC BY-NC 4.0', 'https://creativecommons.org/licenses/by-nc/4.0/')).toBeUndefined()
    expect(licenseInfo('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/')).toBeDefined()
  })

  it('keeps each credit to one Markdown row', () => {
    expect(clean('<span>one</span> &lt;em&gt; two&#124;three\n')).toBe('one two three')
    const rows = credits([{
      file: 'frame.jpg', Model: '<em>Camera</em>\n|24', artist: 'a\r\nb|c', title: '[Sample] | Frame',
      license: '<a>Public</a>\n|Domain', source: 'https://example.org/a/'
    }]).split('\n').filter(line => line.startsWith('|'))
    expect(rows).toHaveLength(3)
    expect(rows[2].split('|')).toHaveLength(7)
    expect(rows[2]).toContain('Camera 24 | a b c | [Public Domain]')
  })

  it('rejects two files in the same shoot, reused originals and author concentration', () => {
    const photos = ['1', '2', '3', '4'].map(id => ({
      ...camera(original), id, artist: 'Photographer', title: 'Landscape', license: 'Public Domain',
      sha256: id.repeat(64), DateTimeOriginal: '2023:10:0' + id + ' 07:30:00'
    }))
    expect(() => checkCollection(photos)).toThrow('Too many')
    expect(() => checkCollection([photos[0], { ...photos[1], DateTimeOriginal: '2023:10:01 07:30:03' }])).toThrow('Repeated')
    expect(() => checkCollection([photos[0], { ...photos[1], sha256: photos[0].sha256 }])).toThrow('Repeated')
  })
})
