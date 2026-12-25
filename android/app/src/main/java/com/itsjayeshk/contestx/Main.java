package com.itsjayeshk.contestx;
import android.app.*;
import android.os.*;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.webkit.*;
import android.view.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public class Main extends Activity {
 WebView web;
 static final String ROOT="https://contestx.invalid/";
 static final String[] endpoints={
  "https://contestx.onrender.com/api/contests",
  "https://codeforces.com/api/contest.list?gym=false",
  "https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all",
  "https://leetcode.com/graphql",
  "https://atcoder.jp/contests/?lang=en",
  "https://dmoj.ca/api/v2/contests",
  "https://www.hackerrank.com/rest/contests/upcoming?offset=0&limit=20",
  "https://open.kattis.com/contests"
 };
 public void onCreate(Bundle state){
  super.onCreate(state);
  web=new WebView(this);
  web.setBackgroundColor(Color.rgb(7,8,14));
  android.widget.FrameLayout frame=new android.widget.FrameLayout(this);
  frame.setBackgroundColor(Color.rgb(7,8,14));
  frame.addView(web);
  frame.setOnApplyWindowInsetsListener((v,w)->{
   if(Build.VERSION.SDK_INT>=30){
    android.graphics.Insets i=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
    v.setPadding(i.left,i.top,i.right,i.bottom);
   }
   return w;
  });
  if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
  setContentView(frame); if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::onBackPressed);
  WebSettings s=web.getSettings();
  s.setJavaScriptEnabled(true);
  s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);
  s.setAllowContentAccess(false);
  web.addJavascriptInterface(new Bridge(),"Device");
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){
    Uri u=r.getUrl();
    if("https".equals(u.getScheme()) && u.getHost()!=null && u.getHost().matches("(www[.])?(codechef|codeforces|leetcode|hackerrank)[.]com|atcoder[.]jp|dmoj[.]ca|open[.]kattis[.]com|contestx[.]onrender[.]com")){
     try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(ActivityNotFoundException e){android.widget.Toast.makeText(Main.this,"No browser installed",0).show();}
    }
    return true;
   }
   public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r){
    String url=r.getUrl().toString();
    try{
     if(!url.startsWith(ROOT))throw new IOException();
     String path=url.substring(ROOT.length());
     if(path.matches("feed[0-7]"))return feed(path.charAt(4)-'0');
     if(path.matches("index.html|app.js|schedule.js|extra.js|style.css"))
      return new WebResourceResponse(path.endsWith("js")?"text/javascript":path.endsWith("css")?"text/css":"text/html","UTF-8",getAssets().open(path));
    }catch(Exception ignored){}
    return new WebResourceResponse("text/plain","UTF-8",503,"Unavailable",null,new ByteArrayInputStream(new byte[0]));
   }
  });
  web.loadUrl(ROOT+"index.html");
 }
 WebResourceResponse feed(int index)throws Exception{
  HttpURLConnection c=(HttpURLConnection)new URL(endpoints[index]).openConnection();
  c.setConnectTimeout(6500); c.setReadTimeout(index==0?6500:15000); c.setUseCaches(false);
  c.setRequestProperty("User-Agent","ContestX-Android/1.0 (+https://github.com/itsjayeshk/ContestX)");
  if(index==3){
   c.setDoOutput(true); c.setRequestProperty("Content-Type","application/json");
   try(OutputStream os=c.getOutputStream()){
    os.write("{\"query\":\"query upcomingContests { upcomingContests { title titleSlug startTime duration } }\"}".getBytes(StandardCharsets.UTF_8));
   }
  }
  return new WebResourceResponse("application/json","UTF-8",c.getInputStream());
 }
 public class Bridge{
  @JavascriptInterface public boolean allowed(){
   return getSystemService(NotificationManager.class).areNotificationsEnabled();
  }
  @JavascriptInterface public void ask(){
   runOnUiThread(()->{
    if(Build.VERSION.SDK_INT>=33&&!getPreferences(0).getBoolean("asked",false)){
     getPreferences(0).edit().putBoolean("asked",true).apply();
     requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},1);
    }else startActivity(new Intent("android.settings.APP_NOTIFICATION_SETTINGS").putExtra("android.provider.extra.APP_PACKAGE",getPackageName()));
   });
  }
  @JavascriptInterface public boolean plan(String json){return Reminders.replace(Main.this,json);}
 }
 public void onResume(){super.onResume();if(web!=null)web.evaluateJavascript("window.resumeApp?.()",null);}
 public void onBackPressed(){web.evaluateJavascript("window.goBack?.()",v->{if(!"true".equals(v))moveTaskToBack(true);});}
 public void onDestroy(){web.destroy();super.onDestroy();}
}
