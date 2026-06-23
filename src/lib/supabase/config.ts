export type SupabaseConfig = {
  url: string;
  anonKey: string;
  serviceRoleKey?: string;
  storageBucket: string;
};

function trimValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = trimValue(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = trimValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  if (!url || !anonKey) {
    return null;
  }

  return {
    url,
    anonKey,
    serviceRoleKey: trimValue(process.env.SUPABASE_SERVICE_ROLE_KEY),
    storageBucket: trimValue(process.env.SUPABASE_STORAGE_BUCKET) ?? "legal-documents",
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}
