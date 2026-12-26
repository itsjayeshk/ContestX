package com.itsjayeshk.contestx;

import android.webkit.CookieManager;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Only the ContestX host receives the session. Never send it to schedule providers or JS. */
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

    static JSONObject request(String session, String id, boolean save) throws Exception {
        if (session.isEmpty()) return new JSONObject();
        String path = id == null ? "/api/contests" : "/api/bookmarks";
        HttpURLConnection c = (HttpURLConnection)new URL(Account.SITE + path).openConnection();
        try {
            c.setUseCaches(false);
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(45000);
            c.setRequestProperty("Cookie",session);
            if (id != null) {
                c.setRequestMethod("POST");
                c.setRequestProperty("Origin",Account.SITE);
                c.setRequestProperty("Content-Type","application/json");
                c.setDoOutput(true);
                byte[] body = new JSONObject().put("contestId",id).put("bookmarked",save).toString().getBytes(StandardCharsets.UTF_8);
                try(OutputStream out=c.getOutputStream()){ out.write(body); }
            }
            if(c.getResponseCode()!=200) throw new IOException();
            StringBuilder data=new StringBuilder();
            try(BufferedReader in=new BufferedReader(new InputStreamReader(c.getInputStream(),StandardCharsets.UTF_8))){
                String line;
                while((line=in.readLine())!=null) data.append(line);
            }
            return new JSONObject(data.toString());
        } finally { c.disconnect(); }
    }
}
