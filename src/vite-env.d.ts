/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the CampusPulse API, set per deploy target (see src/config.ts). */
  readonly VITE_API_BASE?: string
  /** Campus Virtual's address, `https://cv.upt.ro` when unset; a test Moodle locally (src/config.ts). */
  readonly VITE_CAMPUS_VIRTUAL_URL?: string
  /** UPT's Microsoft issuer id on Campus Virtual, `6` when unset; empty for none (src/config.ts). */
  readonly VITE_CAMPUS_VIRTUAL_SSO_ISSUER?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
