/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Your Supabase project address, e.g. https://abcd.supabase.co. Leave empty to keep data on the device only. */
  readonly VITE_SUPABASE_URL?: string;
  /** The project's public "anon"/publishable key. It is safe in the browser; row-level security protects the data. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
