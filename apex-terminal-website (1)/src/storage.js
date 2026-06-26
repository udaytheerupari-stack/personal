import { supabase } from "./supabaseClient";

// Drop-in replacement for the Claude-artifact `window.storage` API, backed by a
// single Supabase table (user_data: user_id, key, value jsonb). Keeping the same
// get/set/delete shape means the rest of the app's code barely has to change.

export async function storageGet(key, fallback) {
  try {
    const { data, error } = await supabase
      .from("user_data")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    if (error || !data) return fallback;
    return data.value;
  } catch (e) {
    console.error("storageGet failed", key, e);
    return fallback;
  }
}

export async function storageSet(key, value) {
  try {
    const { data: userData } = await supabase.auth.getUser();
    const user_id = userData?.user?.id;
    if (!user_id) return false;
    const { error } = await supabase
      .from("user_data")
      .upsert({ user_id, key, value, updated_at: new Date().toISOString() }, { onConflict: "user_id,key" });
    if (error) {
      console.error("storageSet failed", key, error);
      return false;
    }
    return true;
  } catch (e) {
    console.error("storageSet failed", key, e);
    return false;
  }
}

export async function storageDelete(key) {
  try {
    const { error } = await supabase.from("user_data").delete().eq("key", key);
    return !error;
  } catch {
    return false;
  }
}

// Uploads a base64 data-URL screenshot to Supabase Storage and returns a path
// you can store on the trade record instead of the raw base64 string.
export async function uploadScreenshot(tradeId, slot, dataUrl) {
  try {
    const { data: userData } = await supabase.auth.getUser();
    const user_id = userData?.user?.id;
    if (!user_id) return null;

    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const ext = blob.type.split("/")[1] || "png";
    const path = `${user_id}/${tradeId}/${slot}.${ext}`;

    const { error } = await supabase.storage
      .from("trade-screenshots")
      .upload(path, blob, { upsert: true, contentType: blob.type });
    if (error) {
      console.error("uploadScreenshot failed", error);
      return null;
    }
    return path;
  } catch (e) {
    console.error("uploadScreenshot failed", e);
    return null;
  }
}

// Resolves a stored screenshot path into a temporary signed URL for display.
export async function getScreenshotUrl(path) {
  if (!path) return null;
  try {
    const { data, error } = await supabase.storage
      .from("trade-screenshots")
      .createSignedUrl(path, 60 * 60); // 1 hour
    if (error) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}
