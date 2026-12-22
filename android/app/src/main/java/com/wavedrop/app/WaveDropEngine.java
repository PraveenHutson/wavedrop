package com.wavedrop.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.nfc.NfcAdapter;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Thread-safe local Wi-Fi (UDP probe/beacon + mDNS NsdManager) + BLE presence engine,
 * QR/IP direct pairing, and direct TCP binary file transfer for WaveDrop Android.
 * All network/radio calls execute strictly off the Android UI thread.
 */
public class WaveDropEngine {

    public interface EventListener {
        void onPeersChanged(String peersJson);
        void onTransferEvent(String eventJson);
        void onNetworkStatus(String statusJson);
        void onProximityTap(String tapJson);
    }

    private static final int DISCOVERY_PORT = 45454;
    private static final int TRANSFER_PORT = 45455;
    private static final String SERVICE_TYPE = "_wavedrop._tcp.";
    private static final UUID BLE_SERVICE_UUID =
        UUID.fromString("7d8c2a10-4b9f-4e6a-9c31-a0b1c2d3e4f5");
    private static final long PEER_TTL_MS = 8000L;
    private static final int CLOSE_PROXIMITY_RSSI = -48; // ~few cm apart
    private static final long PROXIMITY_COOLDOWN_MS = 7000L;

    public static class PeerRecord {
        public final String id;
        public String name;
        public String os;
        public String ip;
        public int port;
        public String transport;
        public boolean pinned;
        public long lastSeenMs;

        PeerRecord(String id, String name, String os, String ip, int port, String transport, boolean pinned) {
            this.id = id;
            this.name = name;
            this.os = os;
            this.ip = ip;
            this.port = port;
            this.transport = transport;
            this.pinned = pinned;
            this.lastSeenMs = System.currentTimeMillis();
        }
    }

    private final Context context;
    private final EventListener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final ConcurrentHashMap<String, PeerRecord> peers = new ConcurrentHashMap<>();
    private final String deviceId;

    private volatile String deviceName;
    private volatile String visibility = "everyone";
    private volatile boolean isReceivingScreen = false;
    private volatile boolean bringTogetherEnabled = true;
    private volatile long lastProximityTriggerMs = 0L;
    private volatile boolean running = false;
    private volatile boolean destroyed = false;
    private volatile boolean cancelRequested = false;
    private volatile String lastStatusJson = "{}";
    private volatile boolean lastShouldAdvertise = false;
    private volatile String lastAdvertisedName = "";

    private WifiManager.MulticastLock multicastLock;
    private DatagramSocket udpSocket;
    private ServerSocket tcpServer;
    private Socket activeClientSocket;
    private NsdManager nsdManager;
    private NsdManager.RegistrationListener nsdRegListener;
    private NsdManager.DiscoveryListener nsdDiscListener;
    private volatile boolean nsdRegistered = false;
    private volatile boolean nsdDiscovering = false;

    private BluetoothLeAdvertiser bleAdvertiser;
    private BluetoothLeScanner bleScanner;
    private volatile boolean bleAdvertising = false;
    private volatile boolean bleScanning = false;

    private volatile long lastSubnetScanMs = 0L;
    private final AtomicBoolean beaconLoopActive = new AtomicBoolean(false);
    private final AtomicBoolean subnetScanActive = new AtomicBoolean(false);
    private volatile List<Uri> sharedUris = Collections.emptyList();

    public WaveDropEngine(Context context, EventListener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
        this.deviceId = "wd-" + UUID.randomUUID().toString().substring(0, 8);
        this.deviceName = getModelName();
        this.nsdManager = (NsdManager) this.context.getSystemService(Context.NSD_SERVICE);
        // Prime cached status off the UI thread
        try {
            JSONObject init = new JSONObject();
            init.put("modelName", this.deviceName);
            init.put("wifiIp", "");
            init.put("wifiEnabled", false);
            init.put("wifiReady", false);
            init.put("btEnabled", false);
            init.put("mdnsActive", false);
            init.put("bleActive", false);
            init.put("serverReady", false);
            init.put("connectUrl", "");
            lastStatusJson = init.toString();
        } catch (Exception ignored) {}
    }

    public String getModelName() {
        return Build.MODEL != null && !Build.MODEL.trim().isEmpty() ? Build.MODEL.trim() : "My Phone";
    }

    public String getCachedStatusJson() {
        return lastStatusJson;
    }

    public void setSharedUris(List<Uri> uris) {
        this.sharedUris = uris != null ? new ArrayList<>(uris) : Collections.emptyList();
    }

    public void updateState(String name, String visibilityMode, boolean receivingMode, boolean bringTogether) {
        if (destroyed) return;
        final String nextName = (name != null && !name.trim().isEmpty()) ? name.trim() : this.deviceName;
        final String nextVis = visibilityMode != null ? visibilityMode : this.visibility;
        final boolean nameChanged = !nextName.equals(this.deviceName);
        final boolean modeChanged = !nextVis.equals(this.visibility) || receivingMode != this.isReceivingScreen || bringTogether != this.bringTogetherEnabled;

        this.deviceName = nextName;
        this.visibility = nextVis;
        this.isReceivingScreen = receivingMode;
        this.bringTogetherEnabled = bringTogether;
        refreshHcePayload();

        if (!running || (!nameChanged && !modeChanged)) return;

        safeExec(() -> {
            boolean adv = shouldAdvertise();
            if (adv != lastShouldAdvertise || (adv && !nextName.equals(lastAdvertisedName))) {
                lastShouldAdvertise = adv;
                lastAdvertisedName = nextName;
                syncAdvertisingState();
            }
            if (adv) {
                sendBeaconOnce();
            } else if (!"off".equals(visibility)) {
                sendProbeOnce();
                if (peers.isEmpty()) scanLocalSubnetAsync();
            }
            emitNetworkStatusAsync();
        });
    }

    public boolean isBringTogetherEnabled() {
        return bringTogetherEnabled;
    }

    public void refreshHcePayload() {
        try {
            String ip = getLocalIpv4();
            JSONObject obj = new JSONObject();
            obj.put("id", deviceId);
            String shortName = deviceName.length() > 24 ? deviceName.substring(0, 24) : deviceName;
            obj.put("name", shortName);
            obj.put("ip", ip);
            obj.put("port", TRANSFER_PORT);
            WaveDropHceService.currentBeaconJson = obj.toString();
            WaveDropHceService.tapAllowed = bringTogetherEnabled && !"off".equals(visibility);
        } catch (Exception ignored) {}
    }

    public void handleNfcTapJson(String json) {
        if (!bringTogetherEnabled || json == null || json.isEmpty()) return;
        try {
            JSONObject obj = new JSONObject(json);
            String id = obj.optString("id", "");
            if (id.isEmpty() || deviceId.equals(id)) return;
            String name = obj.optString("name", "Nearby Phone");
            String ip = obj.optString("ip", "");
            int port = obj.optInt("port", TRANSFER_PORT);
            String transport = !ip.isEmpty() ? "Tap · Wi-Fi" : "Tap · NFC";
            peers.put(id, new PeerRecord(id, name, "Android", ip, port, transport, true));
            emitPeers();
            triggerProximityEvent(id, name, ip, "NFC Tap");
            if (!ip.isEmpty() && !sharedUris.isEmpty()) {
                sendSharedToPeer(id);
            }
        } catch (Exception ignored) {}
    }

    private void triggerProximityEvent(String peerId, String peerName, String ip, String via) {
        long now = System.currentTimeMillis();
        if (now - lastProximityTriggerMs < PROXIMITY_COOLDOWN_MS) return;
        lastProximityTriggerMs = now;
        try {
            JSONObject o = new JSONObject();
            o.put("peerId", peerId);
            o.put("peerName", peerName);
            o.put("ip", ip);
            o.put("via", via);
            final String json = o.toString();
            mainHandler.post(() -> listener.onProximityTap(json));
        } catch (Exception ignored) {}
    }

    public void startAsync() {
        if (destroyed) return;
        safeExec(this::startInternal);
    }

    private synchronized void startInternal() {
        if (destroyed) return;
        if (running) {
            emitNetworkStatusNow();
            return;
        }
        running = true;

        acquireMulticastLock();
        tryAutoEnableRadios();
        startUdpDiscovery();
        startTcpServer();
        lastShouldAdvertise = shouldAdvertise();
        lastAdvertisedName = deviceName;
        refreshHcePayload();
        syncAdvertisingState();
        startNsdDiscovery();
        startBleScanning();
        emitNetworkStatusNow();
    }

    /**
     * Silently turns on Wi-Fi / Bluetooth ONLY on Android versions where the OS permits it
     * (Wi-Fi: Android 8–9 / API < 29; Bluetooth: Android 8–12 / API < 33).
     * On newer Android releases Google blocks silent radio toggling for third-party apps.
     */
    @SuppressLint("MissingPermission")
    @SuppressWarnings("deprecation")
    private void tryAutoEnableRadios() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                WifiManager wm = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
                if (wm != null && !wm.isWifiEnabled()) {
                    wm.setWifiEnabled(true);
                }
            }
        } catch (Exception ignored) {}
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU && hasBleAdvertisePerm()) {
                BluetoothManager bm = (BluetoothManager) context.getSystemService(Context.BLUETOOTH_SERVICE);
                BluetoothAdapter adapter = bm != null ? bm.getAdapter() : null;
                if (adapter != null && !adapter.isEnabled()) {
                    adapter.enable();
                }
            }
        } catch (Exception ignored) {}
    }

    public void stopAsync() {
        safeExec(this::stopInternal);
    }

    private synchronized void stopInternal() {
        if (!running) return;
        running = false;
        beaconLoopActive.set(false);
        lastShouldAdvertise = false;

        stopNsdRegistration();
        stopNsdDiscovery();
        stopBleAdvertising();
        stopBleScanning();

        closeQuietly(udpSocket);
        udpSocket = null;
        closeQuietly(tcpServer);
        tcpServer = null;
        closeQuietly(activeClientSocket);
        activeClientSocket = null;

        releaseMulticastLock();
    }

    public void rescan() {
        if (destroyed) return;
        safeExec(() -> {
            if (!running) {
                startInternal();
                return;
            }
            sendProbeOnce();
            if (shouldAdvertise()) sendBeaconOnce();
            if (!nsdDiscovering) startNsdDiscovery();
            if (!bleScanning) startBleScanning();
            scanLocalSubnetAsync();
            emitPeers();
            emitNetworkStatusNow();
        });
    }

    public void destroy() {
        destroyed = true;
        stopInternal();
        executor.shutdownNow();
    }

    public void cancelTransfer() {
        cancelRequested = true;
        safeExec(() -> closeQuietly(activeClientSocket));
    }

    public String addPeerFromLinkOrIp(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "";
        String input = raw.trim();
        String ip = "";
        int port = TRANSFER_PORT;
        String name = "Direct Device";

        try {
            if (input.startsWith("wavedrop://")) {
                Uri uri = Uri.parse(input);
                String qIp = uri.getQueryParameter("ip");
                String qPort = uri.getQueryParameter("port");
                String qName = uri.getQueryParameter("name");
                if (qIp != null) ip = qIp.trim();
                if (qPort != null) port = Integer.parseInt(qPort.trim());
                if (qName != null && !qName.trim().isEmpty()) name = qName.trim();
            } else {
                String[] parts = input.split(":");
                ip = parts[0].trim();
                if (parts.length > 1) port = Integer.parseInt(parts[1].trim());
                name = ip;
            }
        } catch (Exception ignored) {
            return "";
        }

        if (!ip.matches("^\\d{1,3}(\\.\\d{1,3}){3}$")) return "";
        String id = "qr-" + ip;
        peers.put(id, new PeerRecord(id, name, "Android", ip, port, "QR · Direct", true));
        emitPeers();
        return id;
    }

    private void safeExec(Runnable task) {
        if (destroyed || executor.isShutdown()) return;
        try {
            executor.execute(task);
        } catch (Exception ignored) {}
    }

    private boolean shouldAdvertise() {
        return running && isReceivingScreen && !"off".equals(visibility);
    }

    private void syncAdvertisingState() {
        if (shouldAdvertise()) {
            stopNsdRegistration();
            startNsdRegistration();
            stopBleAdvertising();
            startBleAdvertising();
        } else {
            stopNsdRegistration();
            stopBleAdvertising();
        }
    }

    private void acquireMulticastLock() {
        try {
            WifiManager wm = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
            if (wm != null && multicastLock == null) {
                multicastLock = wm.createMulticastLock("wavedrop-discovery");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
        } catch (Exception ignored) {}
    }

    private void releaseMulticastLock() {
        try {
            if (multicastLock != null && multicastLock.isHeld()) {
                multicastLock.release();
            }
        } catch (Exception ignored) {}
        multicastLock = null;
    }

    // ==================== UDP BROADCAST + INSTANT PROBE ====================

    private void startUdpDiscovery() {
        if (beaconLoopActive.getAndSet(true)) return;

        safeExec(() -> {
            try {
                udpSocket = new DatagramSocket(null);
                udpSocket.setReuseAddress(true);
                udpSocket.setBroadcast(true);
                udpSocket.bind(new InetSocketAddress(DISCOVERY_PORT));
                sendProbeOnce();
                byte[] buf = new byte[2048];
                while (running && udpSocket != null && !udpSocket.isClosed()) {
                    DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                    udpSocket.receive(pkt);
                    String text = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8);
                    String senderIp = pkt.getAddress() != null ? pkt.getAddress().getHostAddress() : null;
                    if (senderIp == null) continue;
                    handleUdpPacket(text, senderIp);
                }
            } catch (Exception ignored) {}
        });

        safeExec(() -> {
            while (running && beaconLoopActive.get()) {
                try {
                    Thread.sleep(2000L);
                } catch (InterruptedException e) {
                    break;
                }
                if (!running) break;
                if (shouldAdvertise()) {
                    sendBeaconOnce();
                } else if (!"off".equals(visibility)) {
                    sendProbeOnce();
                }
                pruneStalePeers();
            }
        });
    }

    private void sendBeaconOnce() {
        safeExec(() -> {
            try {
                JSONObject obj = new JSONObject();
                obj.put("type", "beacon");
                obj.put("id", deviceId);
                obj.put("name", deviceName);
                obj.put("os", "Android");
                obj.put("port", TRANSFER_PORT);
                obj.put("ready", shouldAdvertise());
                broadcastJson(obj.toString());
            } catch (Exception ignored) {}
        });
    }

    private void sendProbeOnce() {
        safeExec(() -> {
            try {
                JSONObject obj = new JSONObject();
                obj.put("type", "probe");
                obj.put("id", deviceId);
                broadcastJson(obj.toString());
            } catch (Exception ignored) {}
        });
    }

    private void broadcastJson(String json) {
        DatagramSocket s = udpSocket;
        if (s == null || s.isClosed()) return;
        byte[] data = json.getBytes(StandardCharsets.UTF_8);
        sendPacket(s, data, "255.255.255.255");
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                    InetAddress bcast = ia.getBroadcast();
                    if (bcast instanceof Inet4Address) {
                        sendPacket(s, data, bcast.getHostAddress());
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    private void sendPacket(DatagramSocket s, byte[] data, String host) {
        try {
            s.send(new DatagramPacket(data, data.length, InetAddress.getByName(host), DISCOVERY_PORT));
        } catch (Exception ignored) {}
    }

    private void handleUdpPacket(String text, String senderIp) {
        try {
            JSONObject obj = new JSONObject(text);
            String id = obj.optString("id", "");
            if (id.isEmpty() || deviceId.equals(id)) return;

            String type = obj.optString("type", "beacon");
            if ("probe".equals(type)) {
                if (shouldAdvertise()) {
                    JSONObject reply = new JSONObject();
                    reply.put("type", "beacon");
                    reply.put("id", deviceId);
                    reply.put("name", deviceName);
                    reply.put("os", "Android");
                    reply.put("port", TRANSFER_PORT);
                    reply.put("ready", true);
                    DatagramSocket s = udpSocket;
                    if (s != null && !s.isClosed()) {
                        sendPacket(s, reply.toString().getBytes(StandardCharsets.UTF_8), senderIp);
                    }
                }
                return;
            }

            boolean ready = obj.optBoolean("ready", true);
            if (!ready) {
                if (peers.remove(id) != null) emitPeers();
                return;
            }
            String name = obj.optString("name", "WaveDrop Device");
            String os = obj.optString("os", "Android");
            int port = obj.optInt("port", TRANSFER_PORT);

            PeerRecord existing = peers.get(id);
            boolean changed = existing == null ||
                !existing.name.equals(name) ||
                !senderIp.equals(existing.ip);
            peers.put(id, new PeerRecord(id, name, os, senderIp, port, "Wi-Fi", false));
            if (changed) emitPeers();
        } catch (Exception ignored) {}
    }

    private void pruneStalePeers() {
        long now = System.currentTimeMillis();
        boolean removed = false;
        for (Map.Entry<String, PeerRecord> entry : peers.entrySet()) {
            if (!entry.getValue().pinned && now - entry.getValue().lastSeenMs > PEER_TTL_MS) {
                peers.remove(entry.getKey());
                removed = true;
            }
        }
        if (removed) emitPeers();
    }

    // ==================== ANDROID NSD (mDNS) ====================

    private boolean hasNearbyWifiPerm() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(context, Manifest.permission.NEARBY_WIFI_DEVICES)
                == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private void startNsdRegistration() {
        if (nsdManager == null || nsdRegistered || !hasNearbyWifiPerm()) return;
        try {
            NsdServiceInfo info = new NsdServiceInfo();
            String safeName = deviceName.replaceAll("[^A-Za-z0-9 ]", "").trim();
            if (safeName.isEmpty()) safeName = "Phone";
            info.setServiceName("WaveDrop-" + safeName);
            info.setServiceType(SERVICE_TYPE);
            info.setPort(TRANSFER_PORT);
            final NsdManager.RegistrationListener regListener = new NsdManager.RegistrationListener() {
                @Override public void onServiceRegistered(NsdServiceInfo s) { nsdRegistered = true; }
                @Override public void onRegistrationFailed(NsdServiceInfo s, int e) { nsdRegistered = false; }
                @Override public void onServiceUnregistered(NsdServiceInfo s) { nsdRegistered = false; }
                @Override public void onUnregistrationFailed(NsdServiceInfo s, int e) {}
            };
            nsdRegListener = regListener;
            nsdManager.registerService(info, NsdManager.PROTOCOL_DNS_SD, regListener);
        } catch (Exception ignored) { nsdRegistered = false; }
    }

    private void stopNsdRegistration() {
        NsdManager.RegistrationListener l = nsdRegListener;
        nsdRegListener = null;
        if (nsdManager == null || l == null) {
            nsdRegistered = false;
            return;
        }
        try { nsdManager.unregisterService(l); } catch (Exception ignored) {}
        nsdRegistered = false;
    }

    private void startNsdDiscovery() {
        if (nsdManager == null || nsdDiscovering || !hasNearbyWifiPerm()) return;
        try {
            final NsdManager.DiscoveryListener discListener = new NsdManager.DiscoveryListener() {
                @Override public void onStartDiscoveryFailed(String t, int e) { nsdDiscovering = false; }
                @Override public void onStopDiscoveryFailed(String t, int e) { nsdDiscovering = false; }
                @Override public void onDiscoveryStarted(String t) { nsdDiscovering = true; }
                @Override public void onDiscoveryStopped(String t) { nsdDiscovering = false; }
                @Override public void onServiceLost(NsdServiceInfo s) {}

                @Override
                public void onServiceFound(NsdServiceInfo service) {
                    if (service.getServiceType() == null || !service.getServiceType().contains("_wavedrop")) return;
                    try {
                        nsdManager.resolveService(service, new NsdManager.ResolveListener() {
                            @Override public void onResolveFailed(NsdServiceInfo s, int e) {}
                            @Override public void onServiceResolved(NsdServiceInfo resolved) {
                                InetAddress host = resolved.getHost();
                                if (host == null) return;
                                String ip = host.getHostAddress();
                                if (ip == null || ip.equals(getLocalIpv4())) return;
                                String cleanName = resolved.getServiceName()
                                    .replaceFirst("^WaveDrop-", "").trim();
                                if (cleanName.isEmpty()) cleanName = "WaveDrop Device";
                                for (PeerRecord p : peers.values()) {
                                    if (ip.equals(p.ip)) {
                                        p.lastSeenMs = System.currentTimeMillis();
                                        return;
                                    }
                                }
                                String id = "nsd-" + ip;
                                peers.put(id, new PeerRecord(id, cleanName, "Android", ip, resolved.getPort(), "Wi-Fi", false));
                                emitPeers();
                            }
                        });
                    } catch (Exception ignored) {}
                }
            };
            nsdDiscListener = discListener;
            nsdManager.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discListener);
        } catch (Exception ignored) { nsdDiscovering = false; }
    }

    private void stopNsdDiscovery() {
        NsdManager.DiscoveryListener l = nsdDiscListener;
        nsdDiscListener = null;
        if (nsdManager == null || l == null) {
            nsdDiscovering = false;
            return;
        }
        try { nsdManager.stopServiceDiscovery(l); } catch (Exception ignored) {}
        nsdDiscovering = false;
    }

    // ==================== BLUETOOTH LE PRESENCE ====================

    private final AdvertiseCallback bleAdvCallback = new AdvertiseCallback() {
        @Override public void onStartSuccess(AdvertiseSettings settingsInEffect) {
            bleAdvertising = true;
            emitNetworkStatusAsync();
        }
        @Override public void onStartFailure(int errorCode) {
            bleAdvertising = false;
            emitNetworkStatusAsync();
        }
    };

    private final ScanCallback bleScanCallback = new ScanCallback() {
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            if (result == null || result.getScanRecord() == null) return;
            String addr = result.getDevice() != null ? result.getDevice().getAddress() : "ble";
            byte[] svcData = result.getScanRecord().getServiceData(new ParcelUuid(BLE_SERVICE_UUID));
            String name = "Nearby Device";
            if (svcData != null && svcData.length > 0) {
                name = new String(svcData, StandardCharsets.UTF_8).trim();
            } else if (result.getScanRecord().getDeviceName() != null) {
                name = result.getScanRecord().getDeviceName();
            }
            if (name.equalsIgnoreCase(deviceName)) return;
            for (PeerRecord p : peers.values()) {
                if ("Wi-Fi".equals(p.transport) && p.name.equalsIgnoreCase(name)) return;
            }
            String id = "ble-" + addr;
            boolean isNew = !peers.containsKey(id);
            peers.put(id, new PeerRecord(id, name, "Android", "", TRANSFER_PORT, "Bluetooth", false));
            if (isNew) emitPeers();

            // AirDrop-style ultra-close BLE proximity fallback when held a few cm apart
            if (bringTogetherEnabled && result.getRssi() >= CLOSE_PROXIMITY_RSSI) {
                String matchId = id;
                String matchIp = "";
                for (PeerRecord p : peers.values()) {
                    if (p.name.equalsIgnoreCase(name) && !p.ip.isEmpty()) {
                        matchId = p.id;
                        matchIp = p.ip;
                        break;
                    }
                }
                triggerProximityEvent(matchId, name, matchIp, "Close Proximity");
            }
        }
    };

    private boolean isWifiEnabled() {
        try {
            WifiManager wm = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
            return wm != null && wm.isWifiEnabled();
        } catch (Exception e) { return false; }
    }

    private boolean isBluetoothEnabled() {
        try {
            BluetoothManager bm = (BluetoothManager) context.getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter a = bm != null ? bm.getAdapter() : null;
            return a != null && a.getState() == BluetoothAdapter.STATE_ON;
        } catch (Exception e) { return false; }
    }

    private boolean hasBleAdvertisePerm() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_ADVERTISE)
                == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private boolean hasBleScanPerm() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN)
                == PackageManager.PERMISSION_GRANTED;
        }
        return ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressLint("MissingPermission")
    private void startBleAdvertising() {
        if (bleAdvertising || !hasBleAdvertisePerm() || !isBluetoothEnabled()) return;
        try {
            BluetoothManager bm = (BluetoothManager) context.getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter = bm != null ? bm.getAdapter() : null;
            if (adapter == null) return;
            bleAdvertiser = adapter.getBluetoothLeAdvertiser();
            if (bleAdvertiser == null) return;

            AdvertiseSettings settings = new AdvertiseSettings.Builder()
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
                .setConnectable(false)
                .build();

            String shortName = deviceName.length() > 14 ? deviceName.substring(0, 14) : deviceName;
            AdvertiseData data = new AdvertiseData.Builder()
                .addServiceUuid(new ParcelUuid(BLE_SERVICE_UUID))
                .build();
            AdvertiseData scanResp = new AdvertiseData.Builder()
                .addServiceData(new ParcelUuid(BLE_SERVICE_UUID), shortName.getBytes(StandardCharsets.UTF_8))
                .build();
            bleAdvertiser.startAdvertising(settings, data, scanResp, bleAdvCallback);
        } catch (Exception ignored) { bleAdvertising = false; }
    }

    @SuppressLint("MissingPermission")
    private void stopBleAdvertising() {
        if (!bleAdvertising || bleAdvertiser == null || !hasBleAdvertisePerm()) {
            bleAdvertising = false;
            return;
        }
        try { bleAdvertiser.stopAdvertising(bleAdvCallback); } catch (Exception ignored) {}
        bleAdvertising = false;
    }

    @SuppressLint("MissingPermission")
    private void startBleScanning() {
        if (bleScanning || !hasBleScanPerm() || !isBluetoothEnabled()) return;
        try {
            BluetoothManager bm = (BluetoothManager) context.getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter = bm != null ? bm.getAdapter() : null;
            if (adapter == null) return;
            bleScanner = adapter.getBluetoothLeScanner();
            if (bleScanner == null) return;

            ScanFilter filter = new ScanFilter.Builder()
                .setServiceUuid(new ParcelUuid(BLE_SERVICE_UUID))
                .build();
            ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build();
            bleScanner.startScan(Collections.singletonList(filter), settings, bleScanCallback);
            bleScanning = true;
        } catch (Exception ignored) { bleScanning = false; }
    }

    @SuppressLint("MissingPermission")
    private void stopBleScanning() {
        if (!bleScanning || bleScanner == null || !hasBleScanPerm()) {
            bleScanning = false;
            return;
        }
        try { bleScanner.stopScan(bleScanCallback); } catch (Exception ignored) {}
        bleScanning = false;
    }

    // ==================== TCP DIRECT TRANSFER ====================

    private void startTcpServer() {
        safeExec(() -> {
            try {
                tcpServer = new ServerSocket();
                tcpServer.setReuseAddress(true);
                tcpServer.bind(new InetSocketAddress(TRANSFER_PORT));
                while (running && tcpServer != null && !tcpServer.isClosed()) {
                    Socket socket = tcpServer.accept();
                    safeExec(() -> handleIncomingTransfer(socket));
                }
            } catch (Exception ignored) {}
        });
    }

    private void handleIncomingTransfer(Socket socket) {
        cancelRequested = false;
        activeClientSocket = socket;
        try (DataInputStream in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
             DataOutputStream out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()))) {
            socket.setSoTimeout(30000);
            JSONObject header = new JSONObject(in.readUTF());
            // Lightweight discovery ping from another WaveDrop phone on the same Wi-Fi/hotspot
            if ("hello".equals(header.optString("type", ""))) {
                JSONObject reply = new JSONObject();
                reply.put("id", deviceId);
                reply.put("name", deviceName);
                reply.put("os", "Android");
                reply.put("port", TRANSFER_PORT);
                reply.put("ready", shouldAdvertise());
                out.writeUTF(reply.toString());
                out.flush();
                // Symmetric discovery so both phones see each other immediately
                String callerId = header.optString("id", "");
                String callerIp = socket.getInetAddress() != null ? socket.getInetAddress().getHostAddress() : "";
                if (!callerId.isEmpty() && !deviceId.equals(callerId) && !callerIp.isEmpty() && header.optBoolean("ready", false)) {
                    peers.put(callerId, new PeerRecord(callerId, header.optString("name", "WaveDrop Device"), "Android", callerIp, TRANSFER_PORT, "Wi-Fi", false));
                    emitPeers();
                }
                return;
            }
            String senderName = header.optString("senderName", "Nearby Device");
            String senderOs = header.optString("senderOs", "Android");
            JSONArray files = header.optJSONArray("files");
            long totalBytes = Math.max(1L, header.optLong("totalBytes", 1L));
            int fileCount = files != null ? files.length() : 0;

            emitTransfer("receiving", "connecting", senderName, senderOs, "Wi-Fi · Direct", fileCount, 4, null, null);
            long receivedTotal = 0L;
            String firstThumb = null;
            byte[] buffer = new byte[64 * 1024];

            for (int i = 0; i < fileCount; i++) {
                JSONObject meta = files.getJSONObject(i);
                String name = sanitizeFileName(meta.optString("name", "WaveDrop_" + System.currentTimeMillis()));
                String mime = meta.optString("mime", "application/octet-stream");
                long size = meta.optLong("size", 0L);

                File temp = File.createTempFile("wd_", ".part", context.getCacheDir());
                long fileRead = 0L;
                try (FileOutputStream fos = new FileOutputStream(temp)) {
                    while (fileRead < size) {
                        if (cancelRequested) throw new Exception("Cancelled");
                        int n = in.read(buffer, 0, (int) Math.min(buffer.length, size - fileRead));
                        if (n < 0) throw new Exception("Connection closed early");
                        fos.write(buffer, 0, n);
                        fileRead += n;
                        receivedTotal += n;
                        int pct = (int) Math.min(99, (receivedTotal * 100L) / totalBytes);
                        emitTransfer("receiving", "transferring", senderName, senderOs, "Wi-Fi · Direct", fileCount, pct, firstThumb, null);
                    }
                }
                if (firstThumb == null && mime.startsWith("image/")) {
                    firstThumb = createThumbFromFile(temp, 320);
                }
                saveToPublicStorage(temp, name, mime);
                //noinspection ResultOfMethodCallIgnored
                temp.delete();
            }

            out.writeUTF("{\"ok\":true}");
            out.flush();
            emitTransfer("receiving", "complete", senderName, senderOs, "Wi-Fi · Direct", fileCount, 100, firstThumb, null);
        } catch (Exception e) {
            emitTransfer("receiving", "error", "Nearby Device", "Android", "Wi-Fi · Direct", 0, 0, null,
                cancelRequested ? "Transfer cancelled" : "Transfer interrupted");
        } finally {
            closeQuietly(socket);
            if (activeClientSocket == socket) activeClientSocket = null;
        }
    }

    private void saveToPublicStorage(File source, String fileName, String mime) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            Uri collection;
            String relPath;
            if (mime.startsWith("image/")) {
                collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                relPath = Environment.DIRECTORY_PICTURES + "/WaveDrop";
            } else if (mime.startsWith("video/")) {
                collection = MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
                relPath = Environment.DIRECTORY_MOVIES + "/WaveDrop";
            } else {
                collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                relPath = Environment.DIRECTORY_DOWNLOADS + "/WaveDrop";
            }
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, relPath);
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);

            Uri target = context.getContentResolver().insert(collection, values);
            if (target == null) return;
            try (InputStream is = new BufferedInputStream(new java.io.FileInputStream(source));
                 OutputStream os = context.getContentResolver().openOutputStream(target)) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = is.read(buf)) > 0) {
                    if (os != null) os.write(buf, 0, n);
                }
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            context.getContentResolver().update(target, done, null, null);
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(
                mime.startsWith("image/") ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS), "WaveDrop");
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            try (InputStream is = new java.io.FileInputStream(source);
                 OutputStream os = new FileOutputStream(new File(dir, fileName))) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
            }
        }
    }

    public void sendSharedToPeer(String peerId) {
        PeerRecord peer = peers.get(peerId);
        if (peer == null) {
            emitTransfer("sending", "error", "Device", "Android", "Wi-Fi", 0, 0, null, "Device is no longer nearby");
            return;
        }
        if (peer.ip == null || peer.ip.isEmpty()) {
            emitTransfer("sending", "error", peer.name, peer.os, "Bluetooth", 0, 0, null,
                "Connect both phones to the same Wi-Fi or hotspot to send files");
            return;
        }
        final List<Uri> toSend = new ArrayList<>(sharedUris);
        if (toSend.isEmpty()) {
            emitTransfer("sending", "error", peer.name, peer.os, "Wi-Fi", 0, 0, null,
                "Select photos in Gallery and tap Share → WaveDrop first");
            return;
        }

        cancelRequested = false;
        safeExec(() -> {
            Socket socket = null;
            try {
                JSONArray filesArr = new JSONArray();
                long totalBytes = 0L;
                List<Long> sizes = new ArrayList<>();
                for (int i = 0; i < toSend.size(); i++) {
                    Uri u = toSend.get(i);
                    String name = queryDisplayName(u, "Photo_" + (i + 1) + ".jpg");
                    long size = querySize(u);
                    String mime = context.getContentResolver().getType(u);
                    if (mime == null) mime = "application/octet-stream";
                    JSONObject f = new JSONObject();
                    f.put("name", name);
                    f.put("size", size);
                    f.put("mime", mime);
                    filesArr.put(f);
                    sizes.add(size);
                    totalBytes += size;
                }
                long safeTotal = Math.max(1L, totalBytes);
                emitTransfer("sending", "connecting", peer.name, peer.os, "Wi-Fi · Direct", toSend.size(), 2, null, null);

                socket = new Socket();
                activeClientSocket = socket;
                socket.connect(new InetSocketAddress(peer.ip, peer.port), 6000);
                socket.setSoTimeout(30000);

                DataOutputStream out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
                DataInputStream in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));

                JSONObject header = new JSONObject();
                header.put("senderName", deviceName);
                header.put("senderOs", "Android");
                header.put("totalBytes", totalBytes);
                header.put("files", filesArr);
                out.writeUTF(header.toString());
                out.flush();

                byte[] buf = new byte[64 * 1024];
                long sentTotal = 0L;
                for (int i = 0; i < toSend.size(); i++) {
                    try (InputStream is = context.getContentResolver().openInputStream(toSend.get(i))) {
                        if (is == null) throw new Exception("Unable to read file");
                        long remaining = sizes.get(i);
                        while (remaining > 0) {
                            if (cancelRequested) throw new Exception("Cancelled");
                            int n = is.read(buf, 0, (int) Math.min(buf.length, remaining));
                            if (n < 0) break;
                            out.write(buf, 0, n);
                            sentTotal += n;
                            remaining -= n;
                            int pct = (int) Math.min(99, (sentTotal * 100L) / safeTotal);
                            emitTransfer("sending", "transferring", peer.name, peer.os, "Wi-Fi · Direct", toSend.size(), pct, null, null);
                        }
                    }
                }
                out.flush();
                in.readUTF();
                emitTransfer("sending", "complete", peer.name, peer.os, "Wi-Fi · Direct", toSend.size(), 100, null, null);
            } catch (Exception e) {
                emitTransfer("sending", "error", peer.name, peer.os, "Wi-Fi · Direct", toSend.size(), 0, null,
                    cancelRequested ? "Transfer cancelled" : "Couldn't reach " + peer.name);
            } finally {
                closeQuietly(socket);
                if (activeClientSocket == socket) activeClientSocket = null;
            }
        });
    }

    // ==================== SUBNET TCP DISCOVERY FALLBACK ====================

    /**
     * Scans the local /24 Wi-Fi or hotspot subnet on TCP port 45455.
     * Reliably discovers real nearby WaveDrop devices even when routers/hotspots
     * silently drop UDP broadcast and mDNS multicast packets.
     */
    private void scanLocalSubnetAsync() {
        long now = System.currentTimeMillis();
        if (destroyed || !running || now - lastSubnetScanMs < 15000L) return;
        if (!subnetScanActive.compareAndSet(false, true)) return;
        lastSubnetScanMs = now;
        safeExec(() -> {
            ExecutorService pool = null;
            try {
                String myIp = getLocalIpv4();
                if (myIp == null || myIp.isEmpty()) return;
                int lastDot = myIp.lastIndexOf('.');
                if (lastDot < 0) return;
                String prefix = myIp.substring(0, lastDot + 1);
                pool = Executors.newFixedThreadPool(10);
                for (int i = 1; i <= 254; i++) {
                    if (!running || destroyed) break;
                    final String targetIp = prefix + i;
                    if (targetIp.equals(myIp)) continue;
                    pool.execute(() -> probeTcpPeer(targetIp));
                }
                pool.shutdown();
                pool.awaitTermination(5, java.util.concurrent.TimeUnit.SECONDS);
            } catch (Exception ignored) {
            } finally {
                if (pool != null) pool.shutdownNow();
                subnetScanActive.set(false);
            }
        });
    }

    private void probeTcpPeer(String targetIp) {
        Socket s = null;
        try {
            s = new Socket();
            s.connect(new InetSocketAddress(targetIp, TRANSFER_PORT), 280);
            s.setSoTimeout(700);
            DataOutputStream out = new DataOutputStream(new BufferedOutputStream(s.getOutputStream()));
            DataInputStream in = new DataInputStream(new BufferedInputStream(s.getInputStream()));
            JSONObject hello = new JSONObject();
            hello.put("type", "hello");
            hello.put("id", deviceId);
            hello.put("name", deviceName);
            hello.put("ready", shouldAdvertise());
            out.writeUTF(hello.toString());
            out.flush();
            String respText = in.readUTF();
            JSONObject resp = new JSONObject(respText);
            String id = resp.optString("id", "");
            if (id.isEmpty() || deviceId.equals(id)) return;
            if (!resp.optBoolean("ready", false)) return;
            String name = resp.optString("name", "WaveDrop Device");
            int port = resp.optInt("port", TRANSFER_PORT);
            PeerRecord existing = peers.get(id);
            boolean changed = existing == null || !existing.name.equals(name) || !targetIp.equals(existing.ip);
            peers.put(id, new PeerRecord(id, name, resp.optString("os", "Android"), targetIp, port, "Wi-Fi", false));
            if (changed) emitPeers();
        } catch (Exception ignored) {
        } finally {
            closeQuietly(s);
        }
    }

    // ==================== HELPERS ====================

    private String queryDisplayName(Uri uri, String fallback) {
        try (Cursor c = context.getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0 && !c.isNull(idx)) return c.getString(idx);
            }
        } catch (Exception ignored) {}
        return fallback;
    }

    private long querySize(Uri uri) {
        try (Cursor c = context.getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.SIZE);
                if (idx >= 0 && !c.isNull(idx)) return c.getLong(idx);
            }
        } catch (Exception ignored) {}
        try (InputStream is = context.getContentResolver().openInputStream(uri)) {
            if (is != null) {
                long total = 0;
                byte[] b = new byte[16 * 1024];
                int n;
                while ((n = is.read(b)) > 0) total += n;
                return total;
            }
        } catch (Exception ignored) {}
        return 0L;
    }

    private String createThumbFromFile(File f, int maxEdge) {
        try {
            BitmapFactory.Options b = new BitmapFactory.Options();
            b.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(f.getAbsolutePath(), b);
            int sample = 1;
            int longest = Math.max(b.outWidth, b.outHeight);
            while (longest / sample > maxEdge * 2) sample *= 2;
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inSampleSize = sample;
            Bitmap bmp = BitmapFactory.decodeFile(f.getAbsolutePath(), o);
            if (bmp == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, 70, out);
            bmp.recycle();
            return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) { return null; }
    }

    private String sanitizeFileName(String name) {
        return name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
    }

    private String getLocalIpv4() {
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                Enumeration<InetAddress> addrs = nif.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress a = addrs.nextElement();
                    if (a instanceof Inet4Address && !a.isLoopbackAddress()) {
                        return a.getHostAddress();
                    }
                }
            }
        } catch (Exception ignored) {}
        return "";
    }

    private String buildConnectUrl(String ip) {
        if (ip == null || ip.isEmpty()) return "";
        try {
            return "wavedrop://connect?ip=" + ip + "&port=" + TRANSFER_PORT
                + "&name=" + URLEncoder.encode(deviceName, "UTF-8");
        } catch (Exception e) {
            return "wavedrop://connect?ip=" + ip + "&port=" + TRANSFER_PORT;
        }
    }

    public void emitNetworkStatusAsync() {
        safeExec(this::emitNetworkStatusNow);
    }

    private void emitNetworkStatusNow() {
        try {
            String ip = getLocalIpv4();
            JSONObject o = new JSONObject();
            o.put("wifiIp", ip);
            o.put("wifiEnabled", isWifiEnabled());
            o.put("wifiReady", !ip.isEmpty());
            o.put("btEnabled", isBluetoothEnabled());
            o.put("mdnsActive", nsdDiscovering || nsdRegistered);
            o.put("bleActive", bleScanning || bleAdvertising);
            o.put("serverReady", tcpServer != null && !tcpServer.isClosed());
            o.put("modelName", getModelName());
            o.put("connectUrl", buildConnectUrl(ip));
            NfcAdapter nfc = NfcAdapter.getDefaultAdapter(context);
            o.put("hasNfc", nfc != null);
            o.put("nfcEnabled", nfc != null && nfc.isEnabled());
            o.put("bringTogether", bringTogetherEnabled);
            final String json = o.toString();
            lastStatusJson = json;
            mainHandler.post(() -> listener.onNetworkStatus(json));
        } catch (Exception ignored) {}
    }

    private void emitPeers() {
        try {
            JSONArray arr = new JSONArray();
            for (PeerRecord p : peers.values()) {
                JSONObject o = new JSONObject();
                o.put("id", p.id);
                o.put("name", p.name);
                o.put("os", p.os);
                o.put("ip", p.ip);
                o.put("route", "Bluetooth".equals(p.transport)
                    ? "Bluetooth nearby"
                    : p.transport != null && p.transport.startsWith("Tap")
                        ? p.transport
                        : "QR · Direct".equals(p.transport)
                            ? "QR · Direct"
                            : "Wi-Fi · Ready");
                o.put("transport", p.transport);
                o.put("trusted", p.pinned);
                arr.put(o);
            }
            final String json = arr.toString();
            mainHandler.post(() -> listener.onPeersChanged(json));
        } catch (Exception ignored) {}
    }

    private void emitTransfer(String direction, String phase, String peerName, String peerOs,
                              String route, int itemCount, int progress, String dataUrl, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("direction", direction);
            o.put("phase", phase);
            o.put("peerName", peerName);
            o.put("peerOs", peerOs);
            o.put("route", route);
            o.put("itemCount", itemCount);
            o.put("progress", progress);
            if (dataUrl != null) o.put("dataUrl", dataUrl);
            if (error != null) o.put("error", error);
            final String json = o.toString();
            mainHandler.post(() -> listener.onTransferEvent(json));
        } catch (Exception ignored) {}
    }

    private void closeQuietly(java.io.Closeable c) {
        if (c == null) return;
        try { c.close(); } catch (Exception ignored) {}
    }
}
