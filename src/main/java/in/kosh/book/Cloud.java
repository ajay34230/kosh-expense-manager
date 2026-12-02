package in.kosh.book;

import android.app.Activity;
import android.content.Intent;
import android.content.IntentSender;

import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Google Drive backups.
 *
 * Backups are JSON files in the hidden "appDataFolder" of the user's own
 * Google Drive. Only Kosh can see that folder, the user's other Drive files
 * are never touched, and the drive.appdata permission is "non-sensitive"
 * (no Google security review needed). Storage counts against the user's
 * free 15 GB.
 *
 * The web UI calls Home.Bridge.cloud(op, arg, id); the answer comes back as
 * cloudResult(id, ok, payload) in JavaScript (see js/cloud.js).
 */
final class Cloud {

    static final int REQ_AUTH = 20;
    private static final String DRIVE = "https://www.googleapis.com/drive/v3/files";
    private static final String UPLOAD = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id";
    private static final Scope APPDATA = new Scope("https://www.googleapis.com/auth/drive.appdata");
    private static final Scope EMAIL = new Scope("email");

    interface Reply { void send(boolean ok, String payload); }
    private interface Job { String run(String token) throws Exception; }
    private static final class Expired extends IOException { }

    private final Activity activity;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private String token;              // cached access token (valid ~1 hour)
    private long tokenTime;
    private Runnable afterConsent;     // job waiting for the Google consent screen
    private Reply consentReply;

    Cloud(Activity activity) { this.activity = activity; }

    String account() { return Bell.prefs(activity).getString("cloud_email", ""); }

    /** Entry point from JavaScript. */
    void call(String op, String arg, Reply reply) {
        switch (op) {
            case "signin":  withToken(true, reply, t -> signIn(t)); break;
            case "list":    withToken(false, reply, t -> list(t).toString()); break;
            case "backup":  withToken(false, reply, t -> backup(t, new JSONObject(arg))); break;
            case "download":withToken(false, reply, t -> JSONObject.quote(http("GET", DRIVE + "/" + arg + "?alt=media", t, null, null))); break;
            case "delete":  withToken(false, reply, t -> delete(t, new JSONArray(arg))); break;
            case "signout":
                Bell.prefs(activity).edit().remove("cloud_email").apply();
                token = null;
                reply.send(true, "{}");
                break;
            default: reply.send(false, JSONObject.quote("Unknown request"));
        }
    }

    /* ---- Authorisation --------------------------------------------------- */

    private void withToken(boolean interactive, Reply reply, Job job) {
        Runnable work = () -> io.execute(() -> {
            try {
                reply.send(true, job.run(token));
            } catch (Expired e) {           // token ran out: get a fresh one once, then retry
                token = null;
                activity.runOnUiThread(() -> withToken(false, reply, job));
            } catch (Exception e) {
                reply.send(false, JSONObject.quote(friendly(e)));
            }
        });
        if (token != null && System.currentTimeMillis() - tokenTime < 45 * 60_000L) { work.run(); return; }

        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(Arrays.asList(APPDATA, EMAIL)).build();
        Identity.getAuthorizationClient(activity).authorize(request)
            .addOnSuccessListener(result -> {
                if (result.hasResolution()) {
                    if (!interactive) { reply.send(false, JSONObject.quote("signin")); return; }
                    try {
                        afterConsent = work;
                        consentReply = reply;
                        IntentSender sender = result.getPendingIntent().getIntentSender();
                        activity.startIntentSenderForResult(sender, REQ_AUTH, null, 0, 0, 0, null);
                    } catch (IntentSender.SendIntentException e) {
                        reply.send(false, JSONObject.quote("Could not open Google sign-in"));
                    }
                } else {
                    keep(result);
                    work.run();
                }
            })
            .addOnFailureListener(e -> reply.send(false, JSONObject.quote(friendly(e))));
    }

    /** Called from Home.onActivityResult after the Google consent screen. */
    void onConsent(int resultCode, Intent data) {
        Runnable work = afterConsent;
        Reply reply = consentReply;
        afterConsent = null;
        consentReply = null;
        if (work == null) return;
        try {
            if (resultCode != Activity.RESULT_OK) { reply.send(false, JSONObject.quote("cancelled")); return; }
            keep(Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(data));
            work.run();
        } catch (Exception e) {
            reply.send(false, JSONObject.quote(e instanceof ApiException ? friendly(e) : "cancelled"));
        }
    }

    private void keep(AuthorizationResult result) {
        token = result.getAccessToken();
        tokenTime = System.currentTimeMillis();
    }

    /* ---- Drive operations ------------------------------------------------ */

    private String signIn(String t) throws Exception {
        String email = new JSONObject(http("GET", "https://www.googleapis.com/oauth2/v3/userinfo", t, null, null)).optString("email");
        Bell.prefs(activity).edit().putString("cloud_email", email).apply();
        return new JSONObject().put("email", email).toString();
    }

    /** Newest first: [{id, name, size, createdTime, appProperties}] */
    private JSONArray list(String t) throws Exception {
        String url = DRIVE + "?spaces=appDataFolder&pageSize=500&orderBy=createdTime%20desc"
            + "&fields=" + URLEncoder.encode("files(id,name,size,createdTime,appProperties)", "UTF-8");
        return new JSONObject(http("GET", url, t, null, null)).optJSONArray("files");
    }

    /** arg: {name, data, entries, keep}. Uploads, then deletes the oldest beyond `keep`. */
    private String backup(String t, JSONObject arg) throws Exception {
        String boundary = "kosh" + UUID.randomUUID();
        JSONObject meta = new JSONObject()
            .put("name", arg.getString("name"))
            .put("parents", new JSONArray().put("appDataFolder"))
            .put("appProperties", new JSONObject().put("entries", String.valueOf(arg.optInt("entries"))));
        String body = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + meta + "\r\n"
            + "--" + boundary + "\r\nContent-Type: application/json\r\n\r\n" + arg.getString("data") + "\r\n"
            + "--" + boundary + "--";
        String id = new JSONObject(http("POST", UPLOAD, t, "multipart/related; boundary=" + boundary,
            body.getBytes(StandardCharsets.UTF_8))).getString("id");

        int keep = Math.max(1, arg.optInt("keep", 15));
        JSONArray all = list(t);
        int removed = 0;
        for (int i = keep; all != null && i < all.length(); i++) {
            http("DELETE", DRIVE + "/" + all.getJSONObject(i).getString("id"), t, null, null);
            removed++;
        }
        return new JSONObject().put("id", id).put("removed", removed).toString();
    }

    private String delete(String t, JSONArray ids) throws Exception {
        for (int i = 0; i < ids.length(); i++) http("DELETE", DRIVE + "/" + ids.getString(i), t, null, null);
        return new JSONObject().put("deleted", ids.length()).toString();
    }

    /* ---- HTTP ------------------------------------------------------------ */

    private static String http(String method, String url, String t, String type, byte[] body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(20_000);
        c.setReadTimeout(60_000);
        c.setRequestProperty("Authorization", "Bearer " + t);
        if (body != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", type);
            try (OutputStream out = c.getOutputStream()) { out.write(body); }
        }
        int code = c.getResponseCode();
        if (code == 401) throw new Expired();
        try (InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream()) {
            String text = read(in);
            if (code >= 400) throw new IOException("Google Drive error " + code);
            return text;
        } finally {
            c.disconnect();
        }
    }

    private static String read(InputStream in) throws IOException {
        if (in == null) return "";
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        for (int n; (n = in.read(chunk)) != -1; ) buf.write(chunk, 0, n);
        return buf.toString("UTF-8");
    }

    /** Short codes the web UI turns into plain-language help (see cloud.js → CLOUD_ERRORS). */
    private static String friendly(Exception e) {
        if (e instanceof java.net.UnknownHostException || e instanceof java.net.SocketTimeoutException)
            return "offline";
        if (e instanceof ApiException) {
            int code = ((ApiException) e).getStatusCode();
            if (code == CommonStatusCodes.DEVELOPER_ERROR) return "setup";          // 10: app not registered / SHA-1 mismatch
            if (code == CommonStatusCodes.NETWORK_ERROR) return "offline";
            if (code == CommonStatusCodes.CANCELED || code == 12501) return "cancelled";
            return "Google error " + code;
        }
        if (String.valueOf(e.getMessage()).contains("error 403")) return "api";   // Drive API not enabled
        String m = e.getMessage();
        return m == null || m.isEmpty() ? "Something went wrong" : m;
    }
}
