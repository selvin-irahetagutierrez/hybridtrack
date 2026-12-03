// Only public values belong here. NEXT_PUBLIC_* variables are inlined into the
// browser bundle; the Supabase publishable (anon) key is designed to be public and
// is safe because every table is protected by row level security.
// Never put the service_role / secret key in a NEXT_PUBLIC_ variable.

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const PDF_BUCKET = "program-pdfs";
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
