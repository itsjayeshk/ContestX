package com.itsjayeshk.contestx;

import android.app.Activity;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;

/** First-party account pages never receive the offline UI's Device bridge. */
public final class Account extends Activity {
    static final String SITE = "https://contestx.onrender.com";
    private WebView browser;
    private String entry;

    static boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && "contestx.onrender.com".equals(uri.getEncodedAuthority());
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        String path = getIntent().getStringExtra("page");
        if (path == null || !path.matches("login|register|dashboard|calendar|analytics|contests|reminders|settings|admin|delete-account")) {
            finish();
            return;
        }
        entry = SITE + "/" + path;
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(7,8,14));
        root.setFitsSystemWindows(true);
        LinearLayout bar = new LinearLayout(this);
        Button close = new Button(this);
        close.setText("‹  App");
        close.setOnClickListener(v -> finish());
        bar.addView(close);
        TextView title = new TextView(this);
        title.setText(Uri.parse(SITE).getHost());
        title.setGravity(Gravity.CENTER);
        bar.addView(title, new LinearLayout.LayoutParams(0,-1,1));
        Button retry = new Button(this);
        retry.setText("Reload");
        retry.setOnClickListener(v -> browser.loadUrl(entry));
        bar.addView(retry);
        root.addView(bar);
        ProgressBar loading = new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        root.addView(loading);
        browser = new WebView(this);
        root.addView(browser,new LinearLayout.LayoutParams(-1,0,1));
        setContentView(root);
        browser.setBackgroundColor(Color.rgb(7,8,14));
        WebSettings s = browser.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        CookieManager.getInstance().setAcceptThirdPartyCookies(browser,false);
        browser.setWebChromeClient(new WebChromeClient(){
            @Override public void onProgressChanged(WebView view,int progress){
                loading.setProgress(progress);
                loading.setVisibility(progress < 100 ? View.VISIBLE : View.GONE);
            }
        });
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                Uri uri = request.getUrl();
                if (trusted(uri)) return false;
                if (request.isForMainFrame() && "https".equals(uri.getScheme())) openExternal(uri);
                return true;
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
                if(req.isForMainFrame()) Toast.makeText(Account.this,"Unable to connect. Check your network and tap Reload.",Toast.LENGTH_LONG).show();
            }
            @Override public void onPageFinished(WebView view,String url){
                CookieManager.getInstance().flush();
            }
        });
        browser.setDownloadListener((url,ua,disposition,mime,size) -> {
            Uri uri = Uri.parse(url);
            if (trusted(uri) && uri.getPath() != null && uri.getPath().endsWith(".ics")) openExternal(uri);
        });
        if(Build.VERSION.SDK_INT>=33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::onBackPressed);
        browser.loadUrl(entry);
    }

    private void openExternal(Uri uri) {
        try { startActivity(new Intent(Intent.ACTION_VIEW,uri)); }
        catch(ActivityNotFoundException e) { Toast.makeText(this,"No browser installed",Toast.LENGTH_SHORT).show(); }
    }

    @Override public void onBackPressed(){
        if(browser != null && browser.canGoBack()) browser.goBack();
        else finish();
    }
    @Override public void onDestroy(){
        if(browser != null) browser.destroy();
        super.onDestroy();
    }
}
