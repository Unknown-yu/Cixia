package com.cixia.vocab;

import java.io.*;
import java.net.*;
import java.security.KeyStore;
import java.util.concurrent.*;

/** 传入两个临时 EC 测试证书库，在本机验证 Android 所用的同一套 TLS 传输。 */
public final class PeerWireTest implements PeerWire.Library {
    String allowed = "", revision = "initial", data;
    int commits;
    String order, phase;
    PeerWire wire;

    PeerWireTest(String file, String sample) throws Exception {
        data = sample;
        KeyStore keys = KeyStore.getInstance("PKCS12");
        char[] password = System.getenv("TEST_PASS").toCharArray();
        try (InputStream in = new FileInputStream(file)) { keys.load(in, password); }
        wire = new PeerWire((KeyStore.PrivateKeyEntry) keys.getEntry("sample",
                new KeyStore.PasswordProtection(password)), this);
    }
    public boolean trusted(String id) { return allowed.equals(id); }
    public String revision() { return revision; }
    public void progress(String id, String phase) { this.phase = phase; }
    public String request(String id, String tx, String op, String payload) {
        if ("snapshot".equals(op)) return data;
        if ("first".equals(op) || "second".equals(op)) order = op;
        if ("commit".equals(op)) commits++;
        else if (!payload.startsWith("词库") || payload.equals(data)) throw new AssertionError("wrong payload");
        return "ok";
    }

    static void run(PeerWireTest a, PeerWireTest b) throws Exception {
        try (ServerSocket server = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            FutureTask<String> remote = new FutureTask<>(() -> {
                try (Socket s = server.accept()) { return b.wire.exchange(s, null); }
            });
            new Thread(remote).start();
            try (Socket s = new Socket(server.getInetAddress(), server.getLocalPort())) {
                if (!a.wire.exchange(s, b.wire.self).equals(b.wire.self)) throw new AssertionError();
            }
            if (!remote.get(3, TimeUnit.SECONDS).equals(a.wire.self)) throw new AssertionError();
        }
    }

    public static void main(String[] args) throws Exception {
        PeerWireTest a = new PeerWireTest(args[0], "词库 A" + "示例".repeat(600000));
        PeerWireTest b = new PeerWireTest(args[1], "词库 B");
        if (a.wire.self.compareTo(b.wire.self) > 0) { PeerWireTest tmp = a; a = b; b = tmp; }
        a.allowed = b.wire.self;
        try { run(a,b); throw new AssertionError("unpaired"); } catch (IOException expected) {}
        if (a.commits + b.commits != 0) throw new AssertionError();
        b.allowed = a.wire.self;
        run(a,b);
        run(a,b);
        if (a.commits != 1 || b.commits != 1) throw new AssertionError("unnecessary writes");
        b.revision = "changed";
        run(a,b);
        if (a.commits != 2 || b.commits != 2) throw new AssertionError("missed change");
        run(b,a);
        if (!"first".equals(a.order) || !"second".equals(b.order) || a.commits != 3 || b.commits != 3)
            throw new AssertionError("reverse changed merge priority");
        if (!"commit".equals(a.phase) || !"commit".equals(b.phase)) throw new AssertionError("phase");
        run(b,a);
        if (a.commits != 3 || b.commits != 3) throw new AssertionError("reverse repeated writes");
        a.allowed = "";
        try { run(a,b); throw new AssertionError("revoked"); } catch (IOException expected) {}
        System.out.println("PASS mutual TLS, one-sided rejection, large transfer, no-op, edit, reverse, revocation");
    }
}
