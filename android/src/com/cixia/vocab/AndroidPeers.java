package com.cixia.vocab;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.SystemClock;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.webkit.WebView;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.util.*;
import java.util.concurrent.*;

/** 生命周期与前台 Activity 一致。未配对且未主动进入配对模式时不监听、不广播。 */
final class AndroidPeers implements PeerWire.Library {
    private static final int PORT = 5179;
    private static final String PREFIX = "CIXIA_ANDROID_1 ";
    // 已生成的密钥不能追加摘要授权。v2 专用于安卓间的双向 TLS。
    private static final String ALIAS = "cixia-android-peer-2";
    private final AtomicFile pins;
    private final WebView web;
    private final Set<String> paired = new HashSet<>();
    private final Map<String, Long> nearby = new HashMap<>();
    private final Map<String, Long> last = new HashMap<>();
    private final Map<String, PeerRoute> routes = new LinkedHashMap<>();
    private volatile String revision = UUID.randomUUID().toString();
    private volatile PeerWire wire;
    private volatile Session session;
    private volatile String failure = "";
    private volatile long pairingUntil;
    private boolean foreground;
    private Pending pending;

    AndroidPeers(WebView web) {
        this.web = web;
        pins = new AtomicFile(new File(web.getContext().getNoBackupFilesDir(), "android-pins.txt"));
        if (pins.getBaseFile().exists()) {
            try {
                for (String id : new String(pins.readFully(), StandardCharsets.UTF_8).split("\n"))
                    if (id.matches("[0-9a-f]{64}")) paired.add(id);
            } catch (IOException e) { failure = "无法读取配对记录，请重新配对"; }
        }
    }

    private static synchronized KeyStore.PrivateKeyEntry identity() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(ALIAS)) {
            KeyPairGenerator gen = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
            gen.initialize(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
                    .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                    // Android TLS 实现可自行计算摘要，再调用 Keystore 签名。
                    .setDigests(KeyProperties.DIGEST_NONE, KeyProperties.DIGEST_SHA256,
                            KeyProperties.DIGEST_SHA384, KeyProperties.DIGEST_SHA512)
                    .build());
            gen.generateKeyPair();
        }
        return (KeyStore.PrivateKeyEntry) store.getEntry(ALIAS, null);
    }

    public String revision() { return revision; }
    void changed() { revision = UUID.randomUUID().toString(); }
    public synchronized boolean trusted(String id) { return foreground && paired.contains(id); }
    private boolean pairing() { return SystemClock.elapsedRealtime() < pairingUntil; }

    synchronized void foreground(boolean active) {
        foreground = active;
        if (!active) { pairingUntil = 0; nearby.clear(); routes.clear(); }
        update();
    }

    private synchronized void update() {
        if (foreground && (!paired.isEmpty() || pairing())) {
            if (session == null) {
                session = new Session();
                new Thread(session, "cixia-discovery").start();
            }
        } else stop();
    }

    private synchronized void stop() {
        Session old = session;
        session = null;
        if (pending != null) { pending.done.countDown(); pending = null; }
        if (old != null) old.close();
    }

    synchronized boolean action(String action, String id) {
        if (!foreground) return false;
        if ("start".equals(action)) {
            pairingUntil = SystemClock.elapsedRealtime() + 120000;
            nearby.clear();
            routes.keySet().retainAll(paired);
            failure = "";
            if (session != null) session.nextAnnouncement = 0;
        } else if ("cancel".equals(action)) {
            pairingUntil = 0;
            nearby.clear();
        } else if ("retry".equals(action)) {
            if (paired.contains(id)) {
                PeerRoute route = routes.get(id);
                if (route != null) route.retry();
                if (session != null) session.nextAnnouncement = 0;
            } else stop();
            failure = "";
        } else {
            Set<String> next = new HashSet<>(paired);
            if ("pair".equals(action)) {
                Long seen = nearby.get(id);
                if (!pairing() || seen == null || SystemClock.elapsedRealtime() - seen > 10000) return false;
                next.add(id);
            } else if ("forget".equals(action)) next.remove(id);
            else return false;
            FileOutputStream stream = null;
            try {
                stream = pins.startWrite();
                for (String key : next) stream.write((key + "\n").getBytes(StandardCharsets.UTF_8));
                pins.finishWrite(stream);
            } catch (IOException e) {
                if (stream != null) pins.failWrite(stream);
                return false;
            }
            paired.clear();
            paired.addAll(next);
            last.remove(id);
            nearby.remove(id);
            if ("forget".equals(action)) { routes.remove(id); stop(); changed(); }
        }
        update();
        return true;
    }

    synchronized String status() {
        try {
            long now = SystemClock.elapsedRealtime();
            JSONArray candidates = new JSONArray(), devices = new JSONArray();
            if (pairing()) for (Map.Entry<String, Long> e : nearby.entrySet())
                if (now - e.getValue() < 10000 && !paired.contains(e.getKey())) candidates.put(e.getKey());
            for (String id : paired) {
                PeerRoute route = routes.get(id);
                boolean active = session != null && id.equals(session.peer) && session.active != null;
                devices.put(new JSONObject().put("id", id).put("last", last.containsKey(id) ? last.get(id) : 0)
                        .put("seen", route != null && route.fresh(now))
                        .put("phase", active ? session.phase : "")
                        .put("problem", route == null ? "" : route.problem));
            }
            return new JSONObject().put("self", wire == null ? "" : wire.self)
                    .put("pairing", pairing()).put("devices", devices).put("nearby", candidates)
                    .put("error", failure).toString();
        } catch (Exception e) { return "{}"; }
    }

    public synchronized void progress(String id, String phase) {
        if (session == null || session.worker != Thread.currentThread()) return;
        if (id != null) session.peer = id;
        session.phase = phase;
    }

    // 词库留在 WebView 的唯一内存状态中。桥接只传事务 ID，不把大 JSON 拼入脚本。
    private static final class Pending {
        final String key = UUID.randomUUID().toString();
        final CountDownLatch done = new CountDownLatch(1);
        String data, result;
    }

    public String request(String id, String tx, String op, String payload) throws Exception {
        Pending p = new Pending();
        synchronized (this) {
            if (!trusted(id) || pending != null || session == null || Thread.currentThread() != session.worker)
                throw new IOException();
            p.data = payload;
            pending = p;
        }
        try {
            web.post(new Runnable() { public void run() {
                synchronized (AndroidPeers.this) {
                    if (pending != p || !trusted(id)) return;
                    web.evaluateJavascript("window.App && App.peers && App.peers.handle('" +
                            p.key + "','" + id + "','" + tx + "','" + op + "')", null);
                }
            }});
            if (!p.done.await(12, TimeUnit.SECONDS)) throw new IOException();
            return p.result;
        } finally {
            synchronized (this) { if (pending == p) pending = null; }
        }
    }

    synchronized String read(String key) { return pending != null && pending.key.equals(key) ? pending.data : null; }
    synchronized void reply(String key, String result) {
        if (pending != null && pending.key.equals(key)) {
            pending.result = result;
            pending.done.countDown();
        }
    }

    private final class Session implements Runnable {
        volatile DatagramSocket udp;
        volatile ServerSocket tcp;
        volatile Socket active;
        volatile Thread worker;
        volatile long nextAnnouncement;
        String peer, phase;
        final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
        private boolean running() { return session == this; }

        void close() {
            timer.shutdownNow();
            if (udp != null) udp.close();
            try { if (tcp != null) tcp.close(); } catch (IOException ignored) {}
            try { if (active != null) active.close(); } catch (IOException ignored) {}
        }

        public void run() {
            WifiManager.MulticastLock lock = null;
            try {
                if (wire == null) wire = new PeerWire(identity(), AndroidPeers.this);
                if (!running()) return;
                WifiManager wifi = (WifiManager) web.getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wifi != null) {
                    lock = wifi.createMulticastLock("cixia:peers");
                    lock.acquire();
                }
                udp = new DatagramSocket(PORT);
                udp.setBroadcast(true);
                udp.setSoTimeout(1000);
                tcp = new ServerSocket(PORT, 4);
                if (!running()) return;
                new Thread(new Runnable() { public void run() { accept(); } }, "cixia-peer-accept").start();
                byte[] buf = new byte[128];
                while (running()) {
                    long now = SystemClock.elapsedRealtime();
                    synchronized (AndroidPeers.this) {
                        if (!running()) return;
                        if (!pairing() && paired.isEmpty()) { stop(); return; }
                        if (active == null) {
                            for (String id : paired) {
                                PeerRoute route = routes.get(id);
                                InetAddress target = route == null ? null : route.due(now);
                                if (target != null) {
                                    begin(new Socket(), id, target);
                                    break;
                                }
                            }
                        }
                    }
                    if (now >= nextAnnouncement) {
                        announce();
                        nextAnnouncement = now + (pairing() ? 2000 : 12000);
                    }
                    DatagramPacket packet = new DatagramPacket(buf, buf.length);
                    try { udp.receive(packet); } catch (SocketTimeoutException ignored) { continue; }
                    if (packet.getPort() != PORT || !packet.getAddress().isSiteLocalAddress()) continue;
                    String message = new String(buf, 0, packet.getLength(), StandardCharsets.US_ASCII);
                    if (!message.startsWith(PREFIX)) continue;
                    String[] parts = message.substring(PREFIX.length()).split(" ");
                    if (parts.length != 2 || !parts[0].matches("[0-9a-f]{64}")) continue;
                    String id = parts[0];
                    if (id.equals(wire.self)) continue;
                    synchronized (AndroidPeers.this) {
                        if (!running()) return;
                        if (pairing() && "pair".equals(parts[1]) && (nearby.size() < 24 || nearby.containsKey(id)))
                            nearby.put(id, now);
                        if (trusted(id) || nearby.containsKey(id)) {
                            PeerRoute route = routes.get(id);
                            if (route == null) routes.put(id, route = new PeerRoute());
                            route.observe(packet.getAddress(), SystemClock.elapsedRealtime(), wire.self.compareTo(id) < 0);
                        }
                    }
                }
            } catch (Exception e) {
                if (running()) failure = "无法启动安卓直连，请检查局域网和系统权限后重试";
            } finally {
                close();
                if (lock != null && lock.isHeld()) lock.release();
                synchronized (AndroidPeers.this) { if (running()) session = null; }
            }
        }

        private void announce() throws SocketException {
            byte[] bytes = (PREFIX + wire.self + (pairing() ? " pair" : " sync")).getBytes(StandardCharsets.US_ASCII);
            for (NetworkInterface net : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!net.isUp() || net.isLoopback()) continue;
                for (InterfaceAddress ia : net.getInterfaceAddresses()) {
                    if (ia.getBroadcast() == null || !ia.getAddress().isSiteLocalAddress()) continue;
                    try { udp.send(new DatagramPacket(bytes, bytes.length, ia.getBroadcast(), PORT)); }
                    catch (IOException ignored) { /* 切换网络后下一轮重试 */ }
                }
            }
        }

        private void accept() {
            try {
                while (running()) {
                    Socket incoming = tcp.accept();
                    begin(incoming, null, incoming.getInetAddress());
                }
            } catch (IOException ignored) { /* 退出前台时关闭监听 */ }
        }

        private void begin(Socket socket, String expected, InetAddress address) throws IOException {
            synchronized (AndroidPeers.this) {
                if (!running() || active != null || paired.isEmpty() || !address.isSiteLocalAddress()) {
                    socket.close();
                    return;
                }
                active = socket;
                peer = expected;
                phase = "connect";
                if (expected == null) {
                    for (String id : paired) {
                        PeerRoute route = routes.get(id);
                        if (route != null && route.matches(address)) { peer = id; break; }
                    }
                }
                worker = new Thread(new Runnable() { public void run() {
                    try (Socket raw = socket) {
                        timer.schedule(new Runnable() { public void run() {
                            try { raw.close(); } catch (IOException ignored) {}
                        }}, 60, TimeUnit.SECONDS);
                        if (expected != null) raw.connect(new InetSocketAddress(address, PORT), 3500);
                        String id = wire.exchange(raw, expected);
                        synchronized (AndroidPeers.this) {
                            if (running() && trusted(id)) {
                                PeerRoute route = routes.get(id);
                                if (route == null) routes.put(id, route = new PeerRoute());
                                long now = SystemClock.elapsedRealtime();
                                route.observe(address, now, wire.self.compareTo(id) < 0);
                                route.completed(now, expected != null);
                                last.put(id, System.currentTimeMillis());
                                failure = "";
                            }
                        }
                    } catch (Exception e) {
                        synchronized (AndroidPeers.this) {
                            if (!running()) return;
                            PeerRoute route = routes.get(peer);
                            if (route != null && paired.contains(peer)) {
                                route.failed(SystemClock.elapsedRealtime(), phase, expected != null);
                            }
                        }
                    } finally { active = null; }
                }}, "cixia-peer-transfer");
                worker.start();
            }
        }
    }
}
