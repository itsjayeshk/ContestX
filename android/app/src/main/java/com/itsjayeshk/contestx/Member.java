package com.itsjayeshk.contestx;

import android.webkit.CookieManager;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Session cookies only travel to the fixed first-party API. */
final class Member {
    private Member() {}

    static String session() {
        String cookies = CookieManager.getInstance().getCookie(Account.SITE + "/");
        if (cookies != null) {
            for (String part : cookies.split(";")) {
                if (part.trim().matches("cx_session=[A-Za-z0-9_-]{43}")) return part.trim();
            }
        }
        return "";
    }

    static JSONObject request(String session, JSONObject edit) throws Exception {
        if (session.isEmpty()) return envelope(401, null);
        String path = edit == null ? "/api/bookmark-sync" : "/api/bookmarks";
        HttpURLConnection c = (HttpURLConnection)new URL(Account.SITE + path).openConnection();
        try {
            c.setUseCaches(false);
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(30000);
            c.setRequestProperty("Cookie", session);
            if (edit != null) {
                c.setRequestMethod("POST");
                c.setRequestProperty("Origin", Account.SITE);
                c.setRequestProperty("Content-Type", "application/json");
                c.setDoOutput(true);
                try (OutputStream out = c.getOutputStream()) {
                    out.write(edit.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = c.getResponseCode();
            InputStream stream = status < 400 ? c.getInputStream() : c.getErrorStream();
            JSONObject data = null;
            if (stream != null) {
                StringBuilder text = new StringBuilder();
                try (BufferedReader in = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = in.readLine()) != null) text.append(line);
                }
                try { data = new JSONObject(text.toString()); } catch (Exception ignored) {}
            }
            return envelope(status, data);
        } finally { c.disconnect(); }
    }

    static JSONObject envelope(int status, JSONObject data) throws Exception {
        return new JSONObject().put("status", status).put("data", data == null ? JSONObject.NULL : data);
    }
}
