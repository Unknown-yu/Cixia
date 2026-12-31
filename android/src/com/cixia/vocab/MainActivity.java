package com.cixia.vocab;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.util.AtomicFile;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;

public class MainActivity extends Activity {

    private static final String TAG = "CiXia";
    private static final String STATE_FILE = "vocab-state.json";
    private static final int REQ_FILE = 1001;
    private ValueCallback<Uri[]> filePathCallback;
    private static final String UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
    private WebView web;
    private AndroidPeers androidPeers;
    private String pendingLemma;
    private boolean pageReady;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView.setWebContentsDebuggingEnabled(true);

        web = new WebView(this);
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                openPendingLemma();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.d(TAG, m.message() + " @" + m.lineNumber());
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "\u9009\u62e9\u6587\u4ef6"), REQ_FILE);
                } catch (Exception e) {
                    Log.e(TAG, "file chooser failed", e);
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });
        androidPeers = new AndroidPeers(web);
        web.addJavascriptInterface(new Bridge(), "NativeBridge");

        setContentView(web);
        web.loadUrl("file:///android_asset/www/index.html");
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String lemma = intent.getStringExtra("lemma");
        if (lemma == null || lemma.length() == 0) return;
        pendingLemma = lemma;
        if (pageReady) openPendingLemma();
    }

    private void openPendingLemma() {
        if (web == null || pendingLemma == null) return;
        final String lemma = pendingLemma;
        pendingLemma = null;
        web.evaluateJavascript(
                "(function(){try{App.openWordFromWidget(" + JSONObject.quote(lemma) + ")}catch(e){}})()", null);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                if (data.getData() != null) {
                    results = new Uri[] { data.getData() };
                } else if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    results = new Uri[n];
                    for (int i = 0; i < n; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript(
                "(function(){try{return String(!!(window.App&&App.handleBack&&App.handleBack()))}catch(e){return 'false'}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value == null || !value.contains("true")) {
                            finish();
                        }
                    }
                });
    }

    @Override
    protected void onResume() {
        super.onResume();
        androidPeers.foreground(true);
    }

    @Override
    protected void onPause() {
        androidPeers.foreground(false);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.removeJavascriptInterface("NativeBridge");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /* ---------------- JS bridge ---------------- */
    private class Bridge {
        @JavascriptInterface public String peerStatus() { return androidPeers.status(); }
        @JavascriptInterface public boolean peerAction(String action, String id) { return androidPeers.action(action, id); }
        @JavascriptInterface public String peerRead(String key) { return androidPeers.read(key); }
        @JavascriptInterface public void peerReply(String key, String result) { androidPeers.reply(key, result); }

        private final AtomicFile peers = new AtomicFile(new File(getNoBackupFilesDir(), "paired-computers.json"));

        @JavascriptInterface
        public String readPeers() {
            try { return new String(peers.readFully(), StandardCharsets.UTF_8); }
            catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public boolean savePeers(String json) {
            FileOutputStream out = null;
            try {
                out = peers.startWrite();
                out.write(json.getBytes(StandardCharsets.UTF_8));
                peers.finishWrite(out);
                return true;
            } catch (Exception e) {
                if (out != null) peers.failWrite(out);
                return false;
            }
        }

        @JavascriptInterface
        public void discoverComputers(final String id) {
            new Thread(new Runnable() {
                @Override public void run() {
                    try { callback(id, 200, LanDiscovery.find()); }
                    catch (Exception e) { callback(id, 0, "自动发现不可用，请手动输入电脑地址"); }
                }
            }).start();
        }

        @JavascriptInterface
        public String deviceName() {
            return android.os.Build.MODEL;
        }

        @JavascriptInterface
        public String readState() {
            File f = new File(getFilesDir(), STATE_FILE);
            if (!f.exists()) return "";
            try {
                return new String(readAll(new FileInputStream(f)), StandardCharsets.UTF_8);
            } catch (Exception e) {
                Log.e(TAG, "readState failed", e);
                return "";
            }
        }

        @JavascriptInterface
        public boolean writeState(String json) {
            File f = new File(getFilesDir(), STATE_FILE);
            File tmp = new File(getFilesDir(), STATE_FILE + ".tmp");
            try {
                try (FileOutputStream out = new FileOutputStream(tmp)) {
                    out.write(json.getBytes(StandardCharsets.UTF_8));
                    out.getFD().sync();
                }
                if (f.exists()) {
                    File bak = new File(getFilesDir(), "vocab-state.bak.json");
                    File copy = new File(getFilesDir(), "vocab-state.bak.tmp");
                    try (FileInputStream in = new FileInputStream(f);
                         FileOutputStream out = new FileOutputStream(copy)) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    }
                    android.system.Os.rename(copy.getPath(), bak.getPath());
                }
                android.system.Os.rename(tmp.getPath(), f.getPath());
                androidPeers.changed();
                return true;
            } catch (Exception e) {
                Log.e(TAG, "writeState failed", e);
                return false;
            }
        }

        @JavascriptInterface
        public boolean hasBak() {
            File bak = new File(getFilesDir(), "vocab-state.bak.json");
            return bak.exists() && bak.length() > 0;
        }

        @JavascriptInterface
        public boolean restoreBak() {
            File bak = new File(getFilesDir(), "vocab-state.bak.json");
            File f = new File(getFilesDir(), STATE_FILE);
            if (!bak.exists() || bak.length() == 0) return false;
            try {
                byte[] data = readAll(new FileInputStream(bak));
                File tmp = new File(getFilesDir(), STATE_FILE + ".restore");
                try (FileOutputStream os = new FileOutputStream(tmp)) { os.write(data); }
                android.system.Os.rename(tmp.getPath(), f.getPath());
                androidPeers.changed();
                return true;
            } catch (Exception e) {
                Log.e(TAG, "restoreBak failed", e);
                return false;
            }
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public boolean shareState(final String json, final String fileName) {
            try {
                File dir = new File(getCacheDir(), "share");
                if (!dir.exists() && !dir.mkdirs()) return false;
                final String name = (fileName == null || fileName.length() == 0)
                        ? "cixia-words.json" : fileName;
                final File f = new File(dir, name);
                OutputStream os = new FileOutputStream(f);
                os.write(json.getBytes(StandardCharsets.UTF_8));
                os.flush();
                os.close();
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            Uri uri = Uri.parse("content://" + ExportProvider.AUTHORITY + "/" + Uri.encode(name));
                            Intent send = new Intent(Intent.ACTION_SEND);
                            send.setType("application/json");
                            send.putExtra(Intent.EXTRA_STREAM, uri);
                            send.putExtra(Intent.EXTRA_SUBJECT, name);
                            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(Intent.createChooser(send,
                                    MainActivity.this.getString(R.string.share_title)));
                        } catch (Exception e) {
                            Log.e(TAG, "share failed", e);
                            Toast.makeText(MainActivity.this,
                                    MainActivity.this.getString(R.string.share_fail) + e.getMessage(),
                                    Toast.LENGTH_LONG).show();
                        }
                    }
                });
                return true;
            } catch (Exception e) {
                Log.e(TAG, "shareState failed", e);
                return false;
            }
        }

        @JavascriptInterface
        public void refreshWidgets() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        VocabWidgetProvider.refreshAll(MainActivity.this);
                    } catch (Exception e) {
                        Log.e(TAG, "refreshWidgets failed", e);
                    }
                }
            });
        }

        @JavascriptInterface
        public String getVersion() {
            return "0.5.1";
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            if (url == null || url.length() == 0) {
                return;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent it = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(it);
                    } catch (Exception e) {
                        Log.e(TAG, "openUrl failed", e);
                        Toast.makeText(MainActivity.this, "没有可用的浏览器", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }

        @JavascriptInterface
        public void request(final String id, final String method, final String url,
                            final String headersJson, final String body) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    doRequest(id, method, url, headersJson, body);
                }
            }).start();
        }
    }

    private void doRequest(String id, String method, String url, String headersJson, String body) {
        int status = 0;
        String text;
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("GET".equalsIgnoreCase(method) ? "GET" : "POST");
            boolean sync = url.contains("/api/sync") || url.contains("/api/pair");
            conn.setConnectTimeout(sync ? 3500 : 15000);
            conn.setReadTimeout(sync ? 30000 : 15000);
            conn.setInstanceFollowRedirects(!sync);
            conn.setRequestProperty("User-Agent", UA);
            conn.setRequestProperty("Accept", "*/*");
            if (headersJson != null && headersJson.trim().length() > 2) {
                JSONObject h = new JSONObject(headersJson);
                Iterator<String> it = h.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    conn.setRequestProperty(k, h.optString(k));
                }
            }
            if (!"GET".equalsIgnoreCase(method) && body != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                OutputStream os = conn.getOutputStream();
                os.write(body.getBytes(StandardCharsets.UTF_8));
                os.close();
            }
            status = conn.getResponseCode();
            InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            text = new String(readAll(is), StandardCharsets.UTF_8);
        } catch (Exception e) {
            status = 0;
            text = e.getClass().getSimpleName() + ": " + (e.getMessage() == null ? "" : e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
        callback(id, status, text);
    }

    private void callback(final String id, final int status, final String text) {
        final WebView target = web;
        if (target == null) return;
        target.post(new Runnable() {
            @Override
            public void run() {
                String js = "App._netCallback(" + JSONObject.quote(id) + "," + status + ","
                        + JSONObject.quote(text) + ")";
                target.evaluateJavascript(js, null);
            }
        });
    }

    private static byte[] readAll(InputStream is) throws Exception {
        if (is == null) return new byte[0];
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
        is.close();
        return bos.toByteArray();
    }
}
