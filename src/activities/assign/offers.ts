import type { CvAssignment } from '../../api/useCampusVirtualActivities'
import type { FileProblem } from './checks'
import type { Conversion } from './convert'
import { kindOfFile } from './files'
import type { StagedFile } from './staging'

/**
 * A conversion offered to fix a problem (spec 05 §5.5): never automatic, only where the result is
 * what the assignment takes. `server` is an office file to PDF, which needs CampusPulse's
 * converter (not in the API yet).
 */
export interface Offer {
  kind: Conversion | 'server'
  ids: string[]
}

const takesPdf = (rules: CvAssignment) => rules.files?.types.includes('.pdf') ?? false
const takesAny = (rules: CvAssignment) => (rules.files?.types.length ?? 0) === 0

/** The offer on one row with a wrong type: text, an image or an office file where PDF is wanted. */
export function rowOffer(
  item: StagedFile,
  rules: CvAssignment,
  problems: FileProblem[],
): Offer | null {
  if (!problems.some((problem) => problem.kind === 'wrongType') || !takesPdf(rules)) return null
  switch (kindOfFile(item.file.name)) {
    case 'text':
      return { kind: 'textToPdf', ids: [item.id] }
    case 'image':
      return { kind: 'imagesToPdf', ids: [item.id] }
    case 'office':
      return { kind: 'server', ids: [item.id] }
    default:
      return null
  }
}

/**
 * The offers that would fix the whole set, shown above the list: several images into one PDF
 * (when images aren't taken, or there are too many files), several PDFs into one (too many), or
 * everything into one .zip (too many, where a zip is taken).
 */
export function setOffers(files: StagedFile[], rules: CvAssignment): Offer[] {
  const limits = rules.files
  if (!limits || files.length < 2) return []
  const tooMany = files.length > limits.maxFiles
  const offers: Offer[] = []
  const images = files.filter((item) => kindOfFile(item.file.name) === 'image')
  const pdfs = files.filter((item) => kindOfFile(item.file.name) === 'pdf')
  const imagesWrong = images.some(
    (item) => limits.types.length > 0 && !limits.types.includes(extensionLower(item.file.name)),
  )
  if ((takesPdf(rules) || takesAny(rules)) && images.length >= 2 && (imagesWrong || tooMany))
    offers.push({ kind: 'imagesToPdf', ids: images.map((item) => item.id) })
  if ((takesPdf(rules) || takesAny(rules)) && pdfs.length >= 2 && tooMany)
    offers.push({ kind: 'pdfsToPdf', ids: pdfs.map((item) => item.id) })
  if (tooMany && (takesAny(rules) || limits.types.includes('.zip')))
    offers.push({ kind: 'zip', ids: files.map((item) => item.id) })
  return offers
}

function extensionLower(name: string): string {
  const at = name.lastIndexOf('.')
  return at > 0 ? name.slice(at).toLowerCase() : ''
}

/** Whether the rows' order matters: something combines or zips them. */
export function orderMatters(offers: Offer[]): boolean {
  return offers.some((offer) => offer.ids.length > 1)
}
