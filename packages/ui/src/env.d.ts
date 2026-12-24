/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The All portals page's address, when it's hosted by itself. Unset: the top of this site. */
  readonly VITE_PROJECT_URL?: string;
  /** "true" in a demo's image, whose sign-in page offers the demo accounts. */
  readonly VITE_DEMO?: string;
  /** "true" in a local image, whose sign-in pages offer the demo accounts. */
  readonly VITE_LOCAL_SIGN_IN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
