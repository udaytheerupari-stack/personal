import { createClient } from "@supabase/supabase-js";

// These come from environment variables (set in .env.local for dev, and in
// Vercel's project settings for production). Never hardcode real keys here —
// the anon key is safe to expose in frontend code (Row Level Security protects
// the actual data), but it should still come from env vars for easy rotation.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    "Missing Supabase environment variables. Create a .env.local file with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example)."
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
