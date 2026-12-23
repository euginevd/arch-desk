/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The project page, for the "Back to the project page" link; the local one on port 5172 when unset. */
  readonly VITE_PROJECT_URL?: string;
  /** "true" in a demo's image, whose sign-in page offers the demo accounts. */
  readonly VITE_DEMO?: string;
  /** "true" in a local image, whose sign-in pages offer the demo accounts. */
  readonly VITE_LOCAL_SIGN_IN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
