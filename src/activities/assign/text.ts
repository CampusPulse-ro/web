import { useTranslation } from 'react-i18next'
import { useBytes } from '../../i18n/bytes'
import type { FileProblem } from './checks'

/** "PDF", "PDF or ZIP": types in words. */
export function useTypesText() {
  const { t } = useTranslation()
  return (types: string[]) => {
    const names = types.map((type) => type.replace(/^\./, '').toUpperCase())
    if (names.length === 0) return t('assign.anyType')
    if (names.length === 1) return t('assign.onlyTypes', { types: names[0] })
    return t('assign.onlyTypes', {
      types: t('assign.typesOr', { list: names.slice(0, -1).join(', '), last: names.at(-1) }),
    })
  }
}

/** A file problem in words (spec 05 §5.4). */
export function useProblemText() {
  const { t } = useTranslation()
  const bytes = useBytes()
  const typesText = useTypesText()
  return (problem: FileProblem, size: number) => {
    switch (problem.kind) {
      case 'wrongType':
        return t('assign.problem.wrongType', { types: typesText(problem.types) })
      case 'tooBig':
        return t('assign.problem.tooBig', { size: bytes(size), max: bytes(problem.max) })
      case 'emptyFile':
        return t('assign.problem.emptyFile')
      case 'duplicate':
        return t('assign.problem.duplicate')
    }
  }
}
