package in.kosh.book;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintManager;
import android.view.View;
import android.view.WindowInsetsController;
import android.window.OnBackInvokedDispatcher;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * The only screen. Hosts the bundled web UI (assets/index.html) in a WebView
 * and gives it a small "Device" bridge for storage, files, printing and
 * notifications. All records stay in app-private storage.
 */
public class Home extends Activity {

    private static final int REQ_EXPORT = 10, REQ_RESTORE = 11, REQ_NOTIFY = 5;
    private static final int MAX_BACKUP_BYTES = 8_000_000;

    private WebView web;
    private Cloud cloud;
    private String pendingExport = "";

    @Override
    public void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        setContentView(web);

        // Keep content clear of the status and navigation bars.
        web.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                         insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        setChrome(0xfff4f2ea, true);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);

        web.getSettings().setJavaScriptEnabled(true);
        // Respect the phone's "Font size" setting, but cap it so very large text can't break layouts.
        float scale = getResources().getConfiguration().fontScale;
        web.getSettings().setTextZoom(Math.round(Math.max(85f, Math.min(scale, 1.15f) * 100f)));
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccessFromFileURLs(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return true; } // no navigation away
        });
        cloud = new Cloud(this);
        web.addJavascriptInterface(new Bridge(), "Device");
        web.loadUrl("file:///android_asset/index.html");

        // Android 13+ back gesture (required when targeting Android 16).
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }

        Bell.scan(this, true);
    }

    /** Ask the web UI to close a sheet / go Home first; leave the app only if it didn't. */
    private void handleBack() {
        web.evaluateJavascript("back()", handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }

    /** Colour the area behind the system bars and pick light/dark bar icons. */
    @SuppressWarnings("deprecation")
    private void setChrome(int color, boolean lightBackground) {
        web.setBackgroundColor(color);
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(color);
        if (Build.VERSION.SDK_INT >= 30) {
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(lightBackground ? mask : 0, mask);
        } else {
            int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            View decor = getWindow().getDecorView();
            decor.setSystemUiVisibility(lightBackground ? decor.getSystemUiVisibility() | flags : decor.getSystemUiVisibility() & ~flags);
        }
    }

    /** Phone switched light/dark mode: let the web UI re-theme itself (Auto setting). */
    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        web.evaluateJavascript("applyTheme(true)", null);
    }

    /** Android back: close the open sheet, then go to Home, then leave. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { handleBack(); } // Android 12 and lower

    /** Methods the web UI can call as window.Device.*  */
    public class Bridge {
        @JavascriptInterface public String read() {
            return Bell.prefs(Home.this).getString("state", "");
        }

        /** The copy saved before the latest one, used if the latest is ever damaged. */
        @JavascriptInterface public String readPrevious() {
            return Bell.prefs(Home.this).getString("state_prev", "");
        }

        @JavascriptInterface public boolean save(String state) {
            String old = Bell.prefs(Home.this).getString("state", "");
            boolean ok = Bell.prefs(Home.this).edit().putString("state_prev", old).putString("state", state).commit();
            if (ok) Bell.scan(Home.this, false); // reschedule alarms for the new rules
            return ok;
        }

        @JavascriptInterface public boolean alertsEnabled() {
            return getSystemService(NotificationManager.class).areNotificationsEnabled();
        }

        @JavascriptInterface public void permission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != 0)
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFY);
            });
        }

        /** True when the phone is in dark mode (WebView alone can't see this reliably). */
        @JavascriptInterface public boolean isNight() {
            return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        }

        /** Called on theme change: hex colour like "#0b1714". */
        @JavascriptInterface public void chrome(String hex, boolean lightBackground) {
            runOnUiThread(() -> {
                try { setChrome(Color.parseColor(hex), lightBackground); } catch (IllegalArgumentException ignored) { }
            });
        }

        /** Google Drive backups. Answer arrives as cloudResult(id, ok, payload) in JS. */
        @JavascriptInterface public void cloud(String op, String arg, String id) {
            runOnUiThread(() -> cloud.call(op, arg, (ok, payload) -> runOnUiThread(() ->
                web.evaluateJavascript("cloudResult(" + JSONObject.quote(id) + "," + ok + "," + payload + ")", null))));
        }

        /** Signed-in Google email, or "" when not connected. */
        @JavascriptInterface public String cloudAccount() {
            return cloud.account();
        }

        @JavascriptInterface public void printPage() {
            runOnUiThread(() -> getSystemService(PrintManager.class)
                .print("Kosh report", web.createPrintDocumentAdapter("Kosh report"), null));
        }

        @JavascriptInterface public void exportFile(String name, String data) {
            runOnUiThread(() -> {
                pendingExport = data;
                Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(name.endsWith(".csv") ? "text/csv" : "application/json")
                    .putExtra(Intent.EXTRA_TITLE, name);
                startActivityForResult(pick, REQ_EXPORT);
            });
        }

        @JavascriptInterface public void restore() {
            runOnUiThread(() -> startActivityForResult(
                new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), REQ_RESTORE));
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == Cloud.REQ_AUTH) { cloud.onConsent(result, data); return; }
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        try {
            if (request == REQ_EXPORT) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    out.write(pendingExport.getBytes(StandardCharsets.UTF_8));
                }
                pendingExport = "";
                Toast.makeText(this, "Saved", Toast.LENGTH_SHORT).show();
            } else if (request == REQ_RESTORE) {
                try (InputStream in = getContentResolver().openInputStream(data.getData());
                     ByteArrayOutputStream buf = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[8192];
                    int n;
                    while ((n = in.read(chunk)) != -1) {
                        buf.write(chunk, 0, n);
                        if (buf.size() > MAX_BACKUP_BYTES) throw new IOException("Backup too large");
                    }
                    web.evaluateJavascript("restoreData(" + JSONObject.quote(buf.toString("UTF-8")) + ")", null);
                }
            }
        } catch (Exception e) {
            Toast.makeText(this, "File operation failed", Toast.LENGTH_SHORT).show();
        }
    }
}
