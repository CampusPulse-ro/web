/**
 * The worker that takes Campus Virtual's answer to a connect (`public/campus-virtual/answer.js`, which
 * says why), from the app's side. Without it (a browser or a window that allows none) the answer opens
 * as a page, which takes it out of its address (`callback.ts`).
 */
import { takeAnswer } from './callback'

const WORKER = '/campus-virtual/answer.js'
/** A connect doesn't wait longer for it. */
const READY_WITHIN_MS = 3000

/** Puts the worker in place: before the tab leaves for Campus Virtual. */
export async function answerWorkerReady(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const late = new Promise<void>((resolve) => setTimeout(resolve, READY_WITHIN_MS))
  await Promise.race([inPlace().catch(() => undefined), late])
}

async function inPlace() {
  const { installing, waiting } = await navigator.serviceWorker.register(WORKER)
  const coming = installing ?? waiting
  if (!coming) return
  await new Promise<void>((resolve) => {
    const look = () => {
      if (coming.state === 'activated' || coming.state === 'redundant') resolve()
    }
    coming.addEventListener('statechange', look)
    look()
  })
}

/** The answer came while this page was still there: `listener` goes on with it (`capturedRedirect`). */
export function onAnswer(listener: () => void): () => void {
  if (!('serviceWorker' in navigator)) return () => undefined
  const hear = ({ data, ports }: MessageEvent<{ type?: string; hash?: string } | null>) => {
    if (data?.type !== 'campus-virtual-answer') return
    const isOurs = takeAnswer(data.hash ?? '')
    ports[0]?.postMessage(isOurs)
    if (isOurs) listener()
  }
  navigator.serviceWorker.addEventListener('message', hear)
  navigator.serviceWorker.startMessages()
  return () => navigator.serviceWorker.removeEventListener('message', hear)
}
