import type { LanguageFn } from 'highlight.js'

/** Each language's grammar, loaded the first time a file needs it. */
const GRAMMARS: Record<string, () => Promise<{ default: LanguageFn }>> = {
  c: () => import('highlight.js/lib/languages/c'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  csharp: () => import('highlight.js/lib/languages/csharp'),
  java: () => import('highlight.js/lib/languages/java'),
  kotlin: () => import('highlight.js/lib/languages/kotlin'),
  python: () => import('highlight.js/lib/languages/python'),
  javascript: () => import('highlight.js/lib/languages/javascript'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  json: () => import('highlight.js/lib/languages/json'),
  xml: () => import('highlight.js/lib/languages/xml'),
  css: () => import('highlight.js/lib/languages/css'),
  scss: () => import('highlight.js/lib/languages/scss'),
  sql: () => import('highlight.js/lib/languages/sql'),
  bash: () => import('highlight.js/lib/languages/bash'),
  powershell: () => import('highlight.js/lib/languages/powershell'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
  ini: () => import('highlight.js/lib/languages/ini'),
  matlab: () => import('highlight.js/lib/languages/matlab'),
  verilog: () => import('highlight.js/lib/languages/verilog'),
  vhdl: () => import('highlight.js/lib/languages/vhdl'),
  php: () => import('highlight.js/lib/languages/php'),
  go: () => import('highlight.js/lib/languages/go'),
  rust: () => import('highlight.js/lib/languages/rust'),
  ruby: () => import('highlight.js/lib/languages/ruby'),
  r: () => import('highlight.js/lib/languages/r'),
  swift: () => import('highlight.js/lib/languages/swift'),
  lua: () => import('highlight.js/lib/languages/lua'),
  dart: () => import('highlight.js/lib/languages/dart'),
  scala: () => import('highlight.js/lib/languages/scala'),
  haskell: () => import('highlight.js/lib/languages/haskell'),
  perl: () => import('highlight.js/lib/languages/perl'),
  makefile: () => import('highlight.js/lib/languages/makefile'),
  dockerfile: () => import('highlight.js/lib/languages/dockerfile'),
  x86asm: () => import('highlight.js/lib/languages/x86asm'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
}

/** A file's language by its extension (`.ned` and `.ini` plain: their grammars mislead). */
const BY_EXTENSION: Record<string, string> = {
  c: 'c',
  h: 'c',
  cc: 'cpp',
  cpp: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  ipynb: 'json',
  xml: 'xml',
  html: 'xml',
  htm: 'xml',
  svg: 'xml',
  css: 'css',
  scss: 'scss',
  sass: 'scss',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'ini',
  cfg: 'ini',
  conf: 'ini',
  properties: 'ini',
  m: 'matlab',
  v: 'verilog',
  sv: 'verilog',
  svh: 'verilog',
  vhd: 'vhdl',
  vhdl: 'vhdl',
  php: 'php',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  r: 'r',
  swift: 'swift',
  lua: 'lua',
  dart: 'dart',
  scala: 'scala',
  hs: 'haskell',
  pl: 'perl',
  mk: 'makefile',
  makefile: 'makefile',
  dockerfile: 'dockerfile',
  asm: 'x86asm',
  s: 'x86asm',
  md: 'markdown',
  markdown: 'markdown',
}

export function languageOf(name: string): string | null {
  const base = name.split('/').pop()?.toLowerCase() ?? ''
  const ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : base
  return BY_EXTENSION[ext] ?? null
}

/** The code with highlight.js's spans (classes styled by our tokens, `.cp-code`), or null. */
export async function highlight(code: string, language: string): Promise<string | null> {
  const load = GRAMMARS[language]
  if (!load) return null
  const hljs = (await import('highlight.js/lib/core')).default
  if (!hljs.getLanguage(language)) hljs.registerLanguage(language, (await load()).default)
  return hljs.highlight(code, { language, ignoreIllegals: true }).value
}
