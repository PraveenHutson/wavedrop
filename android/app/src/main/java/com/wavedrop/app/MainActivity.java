package com.wavedrop.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.IsoDep;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity implements WaveDropEngine.EventListener {

    private static final int PERM_REQUEST_CODE = 4545;
    private static final int BT_ENABLE_CODE = 4546;

    private final ExecutorService shareExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private WaveDropEngine engine;
    private NfcAdapter nfcAdapter;
    private volatile String pendingShareJson = null;
    private boolean jsBridgeAttached = false;
    private boolean nativeReadySent = false;
    private boolean permissionsAskedThisSession = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        engine = new WaveDropEngine(this, this);
        nfcAdapter = NfcAdapter.getDefaultAdapter(this);
        attachJsBridge();
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    @Override
    protected void onStart() {
        super.onStart();
        attachJsBridge();
        mainHandler.postDelayed(() -> {
            if (isFinishing() || isDestroyed()) return;
            if (engine != null) engine.startAsync();
            if (!nativeReadySent) {
                nativeReadySent = true;
                injectNativeFlag();
            } else if (engine != null) {
                engine.emitNetworkStatusAsync();
            }
        }, 500L);
    }

    @Override
    public void onResume() {
        super.onResume();
        attachJsBridge();
        enableNfcReader();
        if (pendingShareJson != null) {
            scheduleShareDispatch(pendingShareJson);
        }
    }

    @Override
    public void onPause() {
        disableNfcReader();
        super.onPause();
    }

    @Override
    protected void onStop() {
        // Only stop discovery when leaving the app, NOT when a system dialog takes focus (onPause)!
        if (engine != null) engine.stopAsync();
        super.onStop();
    }

    private void enableNfcReader() {
        if (nfcAdapter == null || !nfcAdapter.isEnabled()) return;
        try {
            int flags = NfcAdapter.FLAG_READER_NFC_A
                | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK
                | NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS;
            nfcAdapter.enableReaderMode(this, this::onNfcTagDiscovered, flags, null);
        } catch (Exception ignored) {}
    }

    private void disableNfcReader() {
        if (nfcAdapter == null) return;
        try {
            nfcAdapter.disableReaderMode(this);
        } catch (Exception ignored) {}
    }

    private void onNfcTagDiscovered(Tag tag) {
        if (engine == null || !engine.isBringTogetherEnabled()) return;
        IsoDep isoDep = IsoDep.get(tag);
        if (isoDep == null) return;
        try {
            isoDep.connect();
            isoDep.setTimeout(1500);
            byte[] resp = isoDep.transceive(WaveDropHceService.SELECT_APDU_HEADER);
            if (resp != null && resp.length >= 2) {
                int sw1 = resp[resp.length - 2] & 0xFF;
                int sw2 = resp[resp.length - 1] & 0xFF;
                if (sw1 == 0x90 && sw2 == 0x00) {
                    byte[] body = Arrays.copyOf(resp, resp.length - 2);
                    String json = new String(body, StandardCharsets.UTF_8);
                    vibrateTap();
                    engine.handleNfcTapJson(json);
                }
            }
        } catch (Exception ignored) {
        } finally {
            try { isoDep.close(); } catch (Exception ignored) {}
        }
    }

    private void vibrateTap() {
        try {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createOneShot(45, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                v.vibrate(45);
            }
        } catch (Exception ignored) {}
    }

    private void attachJsBridge() {
        if (jsBridgeAttached || bridge == null) return;
        WebView wv = bridge.getWebView();
        if (wv == null) return;
        wv.addJavascriptInterface(new NativeBridge(), "WaveDropNative");
        jsBridgeAttached = true;
    }

    private void injectNativeFlag() {
        if (isFinishing() || isDestroyed() || bridge == null) return;
        WebView wv = bridge.getWebView();
        if (wv == null) return;
        String statusJson = engine != null ? engine.getCachedStatusJson() : "{}";
        try {
            wv.evaluateJavascript(
                "window.__WAVEDROP_NATIVE__ = true;" +
                "window.dispatchEvent(new CustomEvent('wavedrop:native-ready', { detail: " + statusJson + " }));",
                null
            );
        } catch (Exception ignored) {}
    }

    private void requestDiscoveryPermissionsIfNeeded(boolean force) {
        if (!force && permissionsAskedThisSession) return;
        List<String> needed = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            addIfMissing(needed, Manifest.permission.NEARBY_WIFI_DEVICES);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            addIfMissing(needed, Manifest.permission.BLUETOOTH_SCAN);
            addIfMissing(needed, Manifest.permission.BLUETOOTH_ADVERTISE);
            addIfMissing(needed, Manifest.permission.BLUETOOTH_CONNECT);
        } else {
            addIfMissing(needed, Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (!needed.isEmpty()) {
            permissionsAskedThisSession = true;
            try {
                ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), PERM_REQUEST_CODE);
            } catch (Exception ignored) {}
        }
    }

    private void addIfMissing(List<String> list, String perm) {
        if (ContextCompat.checkSelfPermission(this, perm) != PackageManager.PERMISSION_GRANTED) {
            list.add(perm);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PERM_REQUEST_CODE && engine != null && grantResults != null) {
            boolean anyGranted = false;
            for (int r : grantResults) {
                if (r == PackageManager.PERMISSION_GRANTED) {
                    anyGranted = true;
                    break;
                }
            }
            if (anyGranted) engine.rescan();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == BT_ENABLE_CODE && engine != null) {
            engine.rescan();
        }
    }

    private void handleShareIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            return;
        }

        final ArrayList<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (uri != null) uris.add(uri);
        } else {
            ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        }
        if (uris.isEmpty()) return;

        if (engine != null) engine.setSharedUris(uris);

        shareExecutor.execute(() -> {
            JSONArray payload = new JSONArray();
            int limit = Math.min(uris.size(), 25);
            for (int i = 0; i < limit; i++) {
                payload.put(buildSharedItem(uris.get(i), i + 1));
            }
            String json = payload.toString();
            pendingShareJson = json;
            mainHandler.post(() -> scheduleShareDispatch(json));
        });
    }

    private JSONObject buildSharedItem(Uri uri, int index) {
        JSONObject obj = new JSONObject();
        String name = "Shared item " + index;
        double sizeMb = 0.0;

        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (nameIdx >= 0 && !cursor.isNull(nameIdx)) name = cursor.getString(nameIdx);
                if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                    sizeMb = cursor.getLong(sizeIdx) / (1024.0 * 1024.0);
                }
            }
        } catch (Exception ignored) {}

        String mime = getContentResolver().getType(uri);
        String dataUrl = null;
        if (mime != null && mime.startsWith("image/")) {
            dataUrl = createThumbnailDataUrl(uri, 320);
        }

        try {
            obj.put("name", name);
            obj.put("sizeMb", Math.round(sizeMb * 10.0) / 10.0);
            if (dataUrl != null) obj.put("dataUrl", dataUrl);
        } catch (Exception ignored) {}
        return obj;
    }

    private String createThumbnailDataUrl(Uri uri, int maxEdge) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            try (InputStream is = getContentResolver().openInputStream(uri)) {
                BitmapFactory.decodeStream(is, null, bounds);
            }
            int sample = 1;
            int longest = Math.max(bounds.outWidth, bounds.outHeight);
            while (longest / sample > maxEdge * 2) sample *= 2;

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            Bitmap bitmap;
            try (InputStream is = getContentResolver().openInputStream(uri)) {
                bitmap = BitmapFactory.decodeStream(is, null, opts);
            }
            if (bitmap == null) return null;

            int w = bitmap.getWidth();
            int h = bitmap.getHeight();
            float scale = Math.min(1f, (float) maxEdge / Math.max(w, h));
            if (scale < 1f) {
                Bitmap scaled = Bitmap.createScaledBitmap(
                    bitmap,
                    Math.max(1, Math.round(w * scale)),
                    Math.max(1, Math.round(h * scale)),
                    true
                );
                bitmap.recycle();
                bitmap = scaled;
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.JPEG, 74, out);
            bitmap.recycle();
            return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }

    private void scheduleShareDispatch(final String json) {
        long[] delays = { 200L, 800L };
        for (long delay : delays) {
            mainHandler.postDelayed(() -> dispatchEvent("wavedrop:shared-media", json, true), delay);
        }
    }

    private void dispatchEvent(String eventName, String jsonPayload, boolean storeGlobal) {
        if (isFinishing() || isDestroyed() || bridge == null) return;
        WebView webView = bridge.getWebView();
        if (webView == null) return;
        try {
            String prefix = storeGlobal ? ("window.__WAVEDROP_SHARED__ = " + jsonPayload + ";") : "";
            String js = prefix + "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: " + jsonPayload + " }));";
            webView.evaluateJavascript(js, null);
            if (storeGlobal) pendingShareJson = null;
        } catch (Exception ignored) {}
    }

    // ==================== WaveDropEngine.EventListener ====================

    @Override
    public void onPeersChanged(String peersJson) {
        dispatchEvent("wavedrop:peers", peersJson, false);
    }

    @Override
    public void onTransferEvent(String eventJson) {
        dispatchEvent("wavedrop:transfer", eventJson, false);
    }

    @Override
    public void onNetworkStatus(String statusJson) {
        dispatchEvent("wavedrop:network", statusJson, false);
    }

    @Override
    public void onProximityTap(String tapJson) {
        vibrateTap();
        dispatchEvent("wavedrop:proximity-tap", tapJson, false);
    }

    // ==================== JS Interface ====================

    public class NativeBridge {
        @JavascriptInterface
        public void setState(String name, String visibility, boolean isReceiving, boolean bringTogether) {
            if (engine != null) engine.updateState(name, visibility, isReceiving, bringTogether);
        }

        @JavascriptInterface
        public void sendToPeer(String peerId) {
            if (engine != null) engine.sendSharedToPeer(peerId);
        }

        @JavascriptInterface
        public void cancelTransfer() {
            if (engine != null) engine.cancelTransfer();
        }

        @JavascriptInterface
        public void requestPermissions() {
            mainHandler.post(() -> requestDiscoveryPermissionsIfNeeded(false));
        }

        @JavascriptInterface
        public void openWifiPanel() {
            mainHandler.post(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        startActivity(new Intent(Settings.Panel.ACTION_WIFI));
                    } else {
                        startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
                    }
                } catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS)); } catch (Exception ignored) {}
                }
            });
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void enableBluetooth() {
            mainHandler.post(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                        ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.BLUETOOTH_CONNECT)
                            != PackageManager.PERMISSION_GRANTED) {
                        requestDiscoveryPermissionsIfNeeded(true);
                        return;
                    }
                    Intent enableIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
                    startActivityForResult(enableIntent, BT_ENABLE_CODE);
                } catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)); } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void rescanPeers() {
            if (engine != null) engine.rescan();
        }

        @JavascriptInterface
        public String connectByLink(String linkOrIp) {
            return engine != null ? engine.addPeerFromLinkOrIp(linkOrIp) : "";
        }

        @JavascriptInterface
        public String getStatusJson() {
            return engine != null ? engine.getCachedStatusJson() : "{}";
        }

        @JavascriptInterface
        public void refreshNetwork() {
            if (engine != null) engine.emitNetworkStatusAsync();
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (engine != null) engine.destroy();
        shareExecutor.shutdownNow();
        super.onDestroy();
    }
}
