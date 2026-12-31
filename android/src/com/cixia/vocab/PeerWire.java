package com.cixia.vocab;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import javax.net.ssl.*;

/** 安卓直连。两端先用配对时确认的证书指纹验证对方，才交换词库。 */
final class PeerWire {
    static final int LIMIT = 32 * 1024 * 1024;
    interface Library {
        boolean trusted(String id);
        String revision();
        String request(String id, String transaction, String operation, String payload) throws Exception;
        void progress(String id, String phase);
    }

    final String self;
    private final SSLContext tls;
    private final Library library;
    private final ConcurrentHashMap<String, String> previous = new ConcurrentHashMap<>();

    static String fingerprint(X509Certificate certificate) throws CertificateException {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded());
            StringBuilder out = new StringBuilder();
            for (byte b : hash) out.append(Integer.toHexString(256 + (b & 255)).substring(1));
            return out.toString();
        } catch (NoSuchAlgorithmException e) { throw new CertificateException(e); }
    }

    PeerWire(KeyStore.PrivateKeyEntry identity, Library library) throws Exception {
        this.library = library;
        X509Certificate cert = (X509Certificate) identity.getCertificate();
        self = fingerprint(cert);
        X509KeyManager keys = new X509KeyManager() {
            public X509Certificate[] getCertificateChain(String a) { return new X509Certificate[]{cert}; }
            public PrivateKey getPrivateKey(String a) { return identity.getPrivateKey(); }
            public String[] getClientAliases(String t, Principal[] p) { return getServerAliases(t,p); }
            public String[] getServerAliases(String t, Principal[] p) {
                return "EC".equals(t) ? new String[]{"peer"} : null;
            }
            public String chooseServerAlias(String t, Principal[] p, Socket s) {
                return "EC".equals(t) ? "peer" : null;
            }
            public String chooseClientAlias(String[] types, Principal[] p, Socket s) {
                for (String t : types) if ("EC".equals(t)) return "peer";
                return null;
            }
        };
        X509TrustManager pins = new X509TrustManager() {
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            public void checkClientTrusted(X509Certificate[] chain, String auth) throws CertificateException {
                if (chain == null || chain.length != 1 || !library.trusted(fingerprint(chain[0])))
                    throw new CertificateException("设备未配对");
            }
            public void checkServerTrusted(X509Certificate[] chain, String auth) throws CertificateException {
                checkClientTrusted(chain, auth);
            }
        };
        tls = SSLContext.getInstance("TLS");
        tls.init(new KeyManager[]{keys}, new TrustManager[]{pins}, null);
    }

    private static void send(DataOutputStream out, String data) throws IOException {
        if (data == null || data.isEmpty()) throw new IOException("词库尚未就绪");
        byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > LIMIT) throw new IOException("词库超过传输上限");
        out.writeInt(bytes.length);
        out.write(bytes);
        out.flush();
    }

    private static String receive(DataInputStream in) throws IOException {
        int size = in.readInt();
        if (size <= 0 || size > LIMIT) throw new IOException("无效词库长度");
        byte[] bytes = new byte[size];
        in.readFully(bytes);
        return new String(bytes, StandardCharsets.UTF_8);
    }

    // 允许热点任一端发起连接；合并顺序始终由证书指纹决定，与连接方向无关。
    String exchange(Socket raw, String expected) throws Exception {
        boolean client = expected != null;
        library.progress(expected, "tls");
        raw.setSoTimeout(18000);
        try (SSLSocket socket = (SSLSocket) tls.getSocketFactory().createSocket(
                raw, raw.getInetAddress().getHostAddress(), raw.getPort(), true)) {
            socket.setUseClientMode(client);
            socket.setEnabledProtocols(new String[]{"TLSv1.2"});
            if (!client) socket.setNeedClientAuth(true);
            socket.startHandshake();
            String id = fingerprint((X509Certificate) socket.getSession().getPeerCertificates()[0]);
            if (!library.trusted(id) || self.equals(id) || (client && !id.equals(expected)))
                throw new IOException("设备校验失败");
            library.progress(id, "version");
            DataInputStream in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
            DataOutputStream out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
            String rev = library.revision();
            out.writeUTF("library/1");
            out.writeUTF(rev);
            out.flush();
            if (!"library/1".equals(in.readUTF())) throw new IOException("版本不兼容");
            String pair = rev + ":" + in.readUTF();
            if (client) {
                boolean needsSync = !pair.equals(previous.get(id));
                out.writeBoolean(needsSync);
                out.flush();
                if (!needsSync) return id;
            } else if (!in.readBoolean()) return id;

            String tx = UUID.randomUUID().toString();
            library.progress(id, "snapshot");
            String local = library.request(id, tx, "snapshot", "");
            if (local == null || local.isEmpty()) throw new IOException("词库尚未就绪");
            library.progress(id, "transfer");
            String incoming;
            if (client) { send(out, local); incoming = receive(in); }
            else { incoming = receive(in); send(out, local); }
            // 都准备好后再落盘。中断时不回滚对方已写入的内容，重连后重新合并。
            library.progress(id, "merge");
            if (!"ok".equals(library.request(id, tx, self.compareTo(id) < 0 ? "first" : "second", incoming)))
                throw new IOException("等待核对");
            out.writeBoolean(true);
            out.flush();
            if (!in.readBoolean() || !rev.equals(library.revision()) || !library.trusted(id))
                throw new IOException("词库已变化");
            library.progress(id, "commit");
            if (!"ok".equals(library.request(id, tx, "commit", "")))
                throw new IOException("保存未完成");
            out.writeBoolean(true);
            out.flush();
            if (!in.readBoolean()) throw new IOException("等待重试");
            // 只记住本次开始时的版本，发生过写入时下一次会再核对，避免漏掉并发修改。
            if (client) previous.put(id, pair);
            return id;
        }
    }
}
