import { createClient } from "@supabase/supabase-js";
import type { WebSocketLikeConstructor } from "@supabase/realtime-js";
import WebSocket from "ws";
import { getSupabaseConfig } from "@/lib/supabase/config";

const NodeWebSocketTransport = WebSocket as unknown as WebSocketLikeConstructor;

export function createSupabaseServerClient() {
  const config = getSupabaseConfig();

  if (!config) {
    return null;
  }

  return createClient(config.url, config.serviceRoleKey ?? config.anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    realtime: {
      transport: NodeWebSocketTransport,
    },
  });
}
