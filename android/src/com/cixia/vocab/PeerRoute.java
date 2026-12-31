package com.cixia.vocab;

import java.net.InetAddress;

/** 地址只来自当前前台会话。发现只用于路由，发送前仍须校验完整证书指纹。 */
final class PeerRoute {
    private static final long FRESH = 45000;
    private static final long REVERSE_DELAY = 5000;
    private InetAddress address;
    private long seen, next;
    private boolean known, preferred;
    String problem = "";

    void observe(InetAddress ip, long now, boolean preferred) {
        if (!fresh(now) || !ip.equals(address)) {
            next = now + (preferred ? 0 : REVERSE_DELAY);
            problem = "";
        }
        address = ip;
        this.preferred = preferred;
        known = true;
        seen = now;
    }

    boolean fresh(long now) { return known && now - seen < FRESH; }
    boolean matches(InetAddress ip) { return ip.equals(address); }
    void retry() { next = 0; problem = ""; }

    InetAddress due(long now) {
        if (!fresh(now) || now < next) return null;
        next = now + 12000;
        return address;
    }

    void completed(long now, boolean outgoing) {
        problem = "";
        // 成功方向主动复查，另一端等不到连接再接替。
        next = now + 12000 + (outgoing ? 0 : REVERSE_DELAY);
    }

    void failed(long now, String reason, boolean outgoing) {
        problem = reason;
        if (outgoing) next = now + (preferred ? 8000 : 11000);
    }
}
