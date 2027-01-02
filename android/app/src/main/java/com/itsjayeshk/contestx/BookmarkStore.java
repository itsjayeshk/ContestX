package com.itsjayeshk.contestx;

import android.content.Context;
import android.content.SharedPreferences;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.json.JSONArray;
import org.json.JSONObject;

/** Account metadata is bound to the verified cookie fingerprint. No cookie is stored here. */
final class BookmarkStore {
    private final SharedPreferences binding;
    private final SharedPreferences payload;

    BookmarkStore(Context context) {
        binding = context.getSharedPreferences("bookmark_binding", Context.MODE_PRIVATE);
        payload = context.getSharedPreferences("bookmark_edits", Context.MODE_PRIVATE);
    }

    private String fingerprint(String session) {
        if (session.isEmpty()) return "";
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(session.getBytes(StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder();
            for (byte b : digest) out.append(String.format("%02x", b & 255));
            return out.toString();
        } catch (Exception e) { return ""; }
    }

    synchronized void clear() {
        payload.edit().clear().commit();
        binding.edit().clear().commit();
    }

    synchronized String account(String session) {
        String hash = fingerprint(session);
        if (hash.isEmpty() || !hash.equals(binding.getString("fingerprint", ""))) {
            clear();
            return "";
        }
        return binding.getString("account", "");
    }

    synchronized void bind(String session, String account) {
        if (session.isEmpty() || !account.matches("[A-Za-z0-9_-]{1,40}")) return;
        if (!account.equals(account(session))) clear();
        binding.edit().putString("fingerprint", fingerprint(session)).putString("account", account).commit();
    }

    synchronized String read(String session) {
        String account = account(session);
        if (account.isEmpty()) return "{}";
        return payload.getString("state", "{}");
    }

    synchronized boolean save(String session, String account, String json) {
        if (!account.equals(account(session)) || account.isEmpty() || json.length() > 4000000) return false;
        try {
            JSONObject input = new JSONObject(json);
            if (!account.equals(input.optString("accountId"))) return false;
            JSONObject clean = new JSONObject().put("accountId", account);
            JSONArray records = input.getJSONArray("records"), out = new JSONArray();
            for (int i = 0; i < records.length(); i++) {
                JSONObject row = records.getJSONObject(i);
                String id = row.getString("id"), url = row.getString("url");
                int version = row.getInt("version");
                if (!id.matches("[A-Za-z0-9_-]{1,40}") || url.length() > 2048 || !url.startsWith("https://") || version < 0) return false;
                out.put(new JSONObject().put("id", id).put("url", url).put("version", version).put("bookmarked", row.getBoolean("bookmarked")));
            }
            JSONArray queue = input.getJSONArray("queue"), edits = new JSONArray();
            for (int i = 0; i < queue.length(); i++) {
                JSONObject edit = queue.getJSONObject(i);
                String id = edit.getString("id");
                int version = edit.getInt("version");
                if (!id.matches("[A-Za-z0-9_-]{1,40}") || version < 0) return false;
                JSONObject item = new JSONObject().put("id", id).put("version", version).put("desired", edit.getBoolean("desired"));
                if (edit.has("operationId")) {
                    String operation = edit.getString("operationId");
                    if (!operation.matches("[a-f0-9]{32}")) return false;
                    item.put("operationId", operation).put("sentDesired", edit.getBoolean("sentDesired"));
                }
                edits.put(item);
            }
            clean.put("records", out).put("queue", edits);
            return payload.edit().putString("state", clean.toString()).commit();
        } catch (Exception e) { return false; }
    }
}
