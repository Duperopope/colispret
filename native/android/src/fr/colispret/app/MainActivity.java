package fr.colispret.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.window.OnBackInvokedDispatcher;
import android.print.PrintAttributes;
import android.print.PrintJob;
import android.print.PrintManager;
import android.util.Base64;
import android.view.View;
import android.widget.FrameLayout;
import android.webkit.*;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.*;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Offline-only embedded application. No Java object is exposed to JavaScript. */
public final class MainActivity extends Activity {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String HOME = ORIGIN + "/colispret/index.html";
    static final int MAX_BYTES = 10 * 1024 * 1024;
    private static final int OPEN = 41, SAVE = 42;
    private WebView web;
    private boolean connected;
    private WebMessagePort port;
    private ValueCallback<Uri[]> chooser;
    private byte[] pendingExport;
    private boolean busy;
    private boolean destroyed;
    private boolean backPending;
    private PrintJob printJob;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        connected = LocalPolicy.connectedPackage(getPackageName());
        web = new WebView(this);
        web.setBackgroundColor(0xfff4f6fb);
        // WebView does not reliably apply content padding under Android 15 edge-to-edge.
        // Insets belong to a real layout parent so the page is measured inside safe bounds.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xfff8f8f6);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // only user-selected content:// documents
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setBlockNetworkLoads(!connected);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        CookieManager.getInstance().setAcceptCookie(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        WebView.setWebContentsDebuggingEnabled(false);
        ServiceWorkerController.getInstance().getServiceWorkerWebSettings().setBlockNetworkLoads(true);
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) { return blocked(); }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (connected && LocalPolicy.apiRequest(url.toString(), request.getMethod(), request.isForMainFrame())) {
                    return null; // Only the pinned Supabase hostname and API paths may reach the network.
                }
                return resource(url, request.getMethod());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (request.isForMainFrame() && localPage(url)) return false;
                if (request.isForMainFrame() && request.hasGesture() && safeExternal(url)) {
                    new AlertDialog.Builder(MainActivity.this).setTitle("Ouvrir le navigateur ?")
                        .setMessage("Le navigateur ouvrira ce site externe : " + url.getHost())
                        .setNegativeButton("Annuler", null).setPositiveButton("Ouvrir", (d, w) -> {
                            try { startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE)); }
                            catch (ActivityNotFoundException e) { notice("Aucun navigateur disponible."); }
                        }).show();
                }
                return true;
            }
            @Override public void onPageStarted(WebView view, String url, Bitmap icon) { closePort(); }
            @Override public void onPageFinished(WebView view, String url) { if (localPage(Uri.parse(url))) connectBridge(); }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                closePort(); view.destroy();
                new AlertDialog.Builder(MainActivity.this).setTitle("Relancer ColisPrêt")
                    .setMessage("L’affichage s’est arrêté. Les données déjà enregistrées restent sur cet appareil.")
                    .setCancelable(false).setPositiveButton("Relancer", (d,w) -> recreate()).show();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = result;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                List<String> types = new ArrayList<>();
                for (String type : params.getAcceptTypes()) if (type.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.*+-]+")) types.add(type);
                if (!types.isEmpty()) intent.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
                try { startActivityForResult(intent, OPEN); }
                catch (ActivityNotFoundException e) { chooser.onReceiveValue(null); chooser = null; notice("Sélecteur de fichiers indisponible."); }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) { callback.invoke(origin, false, false); }
        });
        web.setDownloadListener((url, agent, disposition, mime, size) -> notice("Utilisez le bouton Exporter de ColisPrêt."));
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        web.loadUrl(HOME);
    }

    static boolean localPage(Uri uri) { return uri != null && LocalPolicy.localPage(uri.toString()); }
    static boolean safeExternal(Uri uri) { return uri != null && LocalPolicy.external(uri.toString()); }
    private WebResourceResponse resource(Uri uri, String method) {
        String path = LocalPolicy.assetPath(uri.toString());
        if (!"GET".equals(method) || path == null) return blocked();
        // Executable resources are still packaged in either profile.
        try {
            InputStream data = getAssets().open(path);
            String mime = URLConnection.guessContentTypeFromName(path);
            if (path.endsWith(".js") || path.endsWith(".mjs")) mime = "text/javascript";
            else if (path.endsWith(".css")) mime = "text/css";
            else if (path.endsWith(".svg")) mime = "image/svg+xml";
            else if (path.endsWith(".json") || path.endsWith(".webmanifest")) mime = "application/json";
            else if (path.endsWith(".woff2")) mime = "font/woff2";
            if (mime == null) mime = "application/octet-stream";
            Map<String,String> headers = new HashMap<>();
            headers.put("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'" +
                (connected ? " " + LocalPolicy.TEAM_API_ORIGIN : "") +
                "; media-src 'self' blob:; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
            headers.put("X-Content-Type-Options", "nosniff");
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, data);
        } catch (IOException e) { return blocked(); }
    }
    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    private void connectBridge() {
        closePort();
        final WebMessagePort[] channel = web.createWebMessageChannel();
        port = channel[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort sender, WebMessage message) {
                if (sender != port || destroyed || !LocalPolicy.localPage(web.getUrl())) return;
                handle(message.getData());
            }
        });
        try {
            String script;
            try (InputStream input = getAssets().open("native-bridge.js")) { script = new String(readAll(input), StandardCharsets.UTF_8); }
            web.evaluateJavascript(script, ignored -> {
                if (!destroyed && port == channel[0] && LocalPolicy.localPage(web.getUrl()))
                    web.postWebMessage(new WebMessage("colispret-native-v1", new WebMessagePort[]{channel[1]}), Uri.parse(ORIGIN));
            });
        } catch (IOException e) { closePort(); notice("Fonctions natives indisponibles."); }
    }
    private void handle(String text) {
        if (text == null || text.length() > MAX_BYTES * 4 / 3 + 4096) { notice("Export limité à 10 Mio."); return; }
        try {
            JSONObject message = new JSONObject(text);
            String action = message.optString("action");
            if (busy) { result(action, "busy"); return; }
            if ("print".equals(action)) choosePrint(cleanName(message.optString("title", "ColisPrêt")));
            else if ("save".equals(action)) {
                String mime = message.optString("mime", "application/octet-stream");
                if (!mime.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+")) mime = "application/octet-stream";
                byte[] bytes = Base64.decode(message.getString("base64"), Base64.NO_WRAP);
                if (bytes.length > MAX_BYTES) { result("save", "too-large"); return; }
                pendingExport = bytes; busy = true;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(mime).putExtra(Intent.EXTRA_LOCAL_ONLY, true).putExtra(Intent.EXTRA_TITLE, cleanName(message.optString("filename", "colispret.json")));
                try { startActivityForResult(intent, SAVE); }
                catch (ActivityNotFoundException e) { pendingExport = null; busy = false; result("save", "unavailable"); }
            }
        } catch (Exception e) { result("native", "invalid"); }
    }
    static String cleanName(String name) { return LocalPolicy.filename(name); }
    private void choosePrint(String title) {
        if (printJob != null && !printJob.isCompleted() && !printJob.isCancelled() && !printJob.isFailed()) { result("print", "busy"); return; }
        busy = true;
        new AlertDialog.Builder(this).setTitle("Format d’impression")
            .setItems(new String[]{"A4", "Étiquette 100 × 150 mm", "Thermique 80 × 150 mm"}, (dialog, selected) -> {
                PrintAttributes.MediaSize media = PrintAttributes.MediaSize.ISO_A4;
                if (selected == 1) media = new PrintAttributes.MediaSize("LABEL_100_150", "100 × 150 mm", 3937, 5906);
                if (selected == 2) media = new PrintAttributes.MediaSize("ROLL_80_150", "80 × 150 mm", 3150, 5906);
                try {
                    PrintManager manager = (PrintManager)getSystemService(PRINT_SERVICE);
                    printJob = manager.print(title, web.createPrintDocumentAdapter(title), new PrintAttributes.Builder()
                        .setMediaSize(media).setMinMargins(PrintAttributes.Margins.NO_MARGINS).build());
                    result("print", "opened");
                } catch (RuntimeException e) { result("print", "unavailable"); notice("Impression indisponible sur cet appareil."); }
                busy = false;
            }).setOnCancelListener(dialog -> { busy = false; result("print", "cancelled"); }).show();
    }
    @Override protected void onActivityResult(int request, int code, Intent data) {
        super.onActivityResult(request, code, data);
        if (request == OPEN && chooser != null) {
            List<Uri> uris = new ArrayList<>();
            if (code == RESULT_OK && data != null) {
                if (data.getClipData() != null) for (int i=0; i<data.getClipData().getItemCount(); i++) uris.add(data.getClipData().getItemAt(i).getUri());
                else if (data.getData() != null) uris.add(data.getData());
            }
            uris.removeIf(uri -> !"content".equals(uri.getScheme()));
            chooser.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0])); chooser = null;
        } else if (request == SAVE) {
            final byte[] bytes = pendingExport; pendingExport = null;
            final Uri uri = data == null ? null : data.getData();
            if (code != RESULT_OK || uri == null || bytes == null || !"content".equals(uri.getScheme())) {
                busy = false; result("save", "cancelled"); return;
            }
            io.execute(() -> {
                boolean ok = false;
                try (OutputStream output = getContentResolver().openOutputStream(uri, "wt")) {
                    if (output != null) { output.write(bytes); output.flush(); ok = true; }
                } catch (IOException | SecurityException ignored) { }
                final boolean saved = ok;
                runOnUiThread(() -> { busy = false; result("save", saved ? "saved" : "error"); notice(saved ? "Fichier enregistré." : "Le fichier n’a pas pu être enregistré."); });
            });
        }
    }
    private void result(String action, String status) {
        if (destroyed || web == null || !LocalPolicy.localPage(web.getUrl())) return;
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('colispret-native-result',{detail:{action:" + JSONObject.quote(action) + ",status:" + JSONObject.quote(status) + "}}))", null);
    }
    private void notice(String text) { if (!destroyed) Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }
    private static byte[] readAll(InputStream input) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] buffer = new byte[8192]; int n;
        while ((n=input.read(buffer))!=-1) out.write(buffer,0,n); return out.toByteArray();
    }
    private void closePort() { if (port != null) { port.close(); port = null; } }
    @Override public void onBackPressed() { handleBack(); }
    private void handleBack() {
        if (backPending || destroyed) return;
        if (web == null || !LocalPolicy.localPage(web.getUrl())) { super.onBackPressed(); return; }
        backPending = true;
        web.evaluateJavascript("window.dispatchEvent(new Event('colispret-native-back',{cancelable:true}))", value -> {
            backPending = false;
            if (!destroyed && !"false".equals(value)) MainActivity.super.onBackPressed();
        });
    }
    @Override protected void onDestroy() {
        destroyed = true; closePort(); pendingExport = null;
        if (chooser != null) { chooser.onReceiveValue(null); chooser = null; }
        io.shutdown(); if (web != null) web.destroy(); super.onDestroy();
    }
}
