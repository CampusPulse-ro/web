/** The orientation tag of a photo's EXIF block, whose TIFF header is at `tiff`. */
function orientationIn(view: DataView, tiff: number): number {
  const little = view.getUint16(tiff) === 0x4949
  const directory = tiff + view.getUint32(tiff + 4, little)
  const entries = view.getUint16(directory, little)
  for (let i = 0; i < entries; i++) {
    const entry = directory + 2 + 12 * i
    if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little)
  }
  return 1
}

/**
 * How a JPEG is to be turned to look right (EXIF 1–8; 1: as it is stored). Phones store a photo as
 * the sensor saw it and only note how it was held, which a PDF doesn't know of.
 */
export function jpegOrientation(bytes: ArrayBuffer): number {
  const view = new DataView(bytes)
  try {
    if (view.getUint16(0) !== 0xffd8) return 1
    for (let at = 2; ; at += 2 + view.getUint16(at + 2)) {
      const marker = view.getUint16(at)
      // "Exif", then two zeros, then the TIFF header.
      if (marker === 0xffe1 && view.getUint32(at + 4) === 0x45786966)
        return orientationIn(view, at + 10)
      // The picture itself begins, or this isn't a JPEG as we know it.
      if (marker === 0xffda || marker >> 8 !== 0xff) return 1
    }
  } catch {
    return 1 // It ends before it says.
  }
}
