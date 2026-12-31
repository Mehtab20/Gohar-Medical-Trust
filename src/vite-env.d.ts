/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CONVEX_URL: string;
  readonly VITE_APP_NAME: string;
  readonly VITE_API_URL?: string;
  /** Supabase project URL, used by the sign-in page only. */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase anon (public) key. Never the service role key. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
