import { useEffect, useState } from 'react'

/** The encodings a course's text files come in: UTF-8, then older Romanian files. */
export const ENCODINGS = ['utf-8', 'windows-1250', 'iso-8859-2', 'windows-1252'] as const
export type Encoding = (typeof ENCODINGS)[number]

/**
 * The file's text: as UTF-8 if it is valid UTF-8, else as Windows-1250 (older Romanian files);
 * `encoding` forces one.
 */
export async function decodeText(
  blob: Blob,
  encoding: Encoding | null,
): Promise<{ text: string; encoding: Encoding }> {
  const bytes = await blob.arrayBuffer()
  if (encoding) return { text: new TextDecoder(encoding).decode(bytes), encoding }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' }
  } catch {
    return { text: new TextDecoder('windows-1250').decode(bytes), encoding: 'windows-1250' }
  }
}

/** The text in a file, decoded, with the encoding it was read in and a way to change it. */
export function useDecodedText(blob: Blob) {
  const [chosen, setChosen] = useState<Encoding | null>(null)
  const [decoded, setDecoded] = useState<{ text: string; encoding: Encoding } | null>(null)
  useEffect(() => {
    let cancelled = false
    void decodeText(blob, chosen).then((result) => {
      if (!cancelled) setDecoded(result)
    })
    return () => {
      cancelled = true
    }
  }, [blob, chosen])
  return { decoded, choose: setChosen }
}
