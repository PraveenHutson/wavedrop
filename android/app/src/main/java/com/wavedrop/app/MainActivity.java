package com.wavedrop.app;

import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private final ExecutorService shareExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile String pendingShareJson = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (pendingShareJson != null) {
            scheduleDispatch(pendingShareJson);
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

        shareExecutor.execute(() -> {
            JSONArray payload = new JSONArray();
            int limit = Math.min(uris.size(), 20);
            for (int i = 0; i < limit; i++) {
                Uri uri = uris.get(i);
                JSONObject item = buildSharedItem(uri, i + 1);
                payload.put(item);
            }
            String json = payload.toString();
            pendingShareJson = json;
            mainHandler.post(() -> scheduleDispatch(json));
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
                if (nameIdx >= 0 && !cursor.isNull(nameIdx)) {
                    name = cursor.getString(nameIdx);
                }
                if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                    sizeMb = cursor.getLong(sizeIdx) / (1024.0 * 1024.0);
                }
            }
        } catch (Exception ignored) {
        }

        String mime = getContentResolver().getType(uri);
        String dataUrl = null;
        if (mime != null && mime.startsWith("image/")) {
            dataUrl = createThumbnailDataUrl(uri, 320);
        }

        try {
            obj.put("name", name);
            obj.put("sizeMb", Math.round(sizeMb * 10.0) / 10.0);
            if (dataUrl != null) obj.put("dataUrl", dataUrl);
        } catch (Exception ignored) {
        }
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
            while (longest / sample > maxEdge * 2) {
                sample *= 2;
            }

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

    private void scheduleDispatch(final String json) {
        long[] delays = { 120L, 650L, 1400L };
        for (long delay : delays) {
            mainHandler.postDelayed(() -> dispatchToWebView(json), delay);
        }
    }

    private void dispatchToWebView(String json) {
        if (bridge == null) return;
        WebView webView = bridge.getWebView();
        if (webView == null) return;
        String js =
            "window.__WAVEDROP_SHARED__ = " + json + ";" +
            "window.dispatchEvent(new CustomEvent('wavedrop:shared-media', { detail: " + json + " }));";
        webView.evaluateJavascript(js, null);
        pendingShareJson = null;
    }

    @Override
    public void onDestroy() {
        shareExecutor.shutdownNow();
        super.onDestroy();
    }
}
