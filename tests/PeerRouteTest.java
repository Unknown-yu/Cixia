package com.cixia.vocab;

import java.net.InetAddress;

public final class PeerRouteTest {
    public static void main(String[] args) throws Exception {
        InetAddress phone = InetAddress.getByName("192.168.43.1");
        InetAddress tablet = InetAddress.getByName("192.168.43.25");
        PeerRoute a = new PeerRoute(), b = new PeerRoute();
        a.observe(tablet, 1000, true);
        b.observe(phone, 1000, false);
        if (!tablet.equals(a.due(1000)) || b.due(1000) != null) throw new AssertionError("first direction");
        a.failed(4500, "connect", true);
        b.observe(phone, 5000, false);
        if (b.due(5999) != null || !phone.equals(b.due(6000))) throw new AssertionError("reverse fallback");
        b.completed(6500, true);
        a.completed(6500, false);
        if (!a.problem.isEmpty() || a.due(18500) != null || !phone.equals(b.due(18500)))
            throw new AssertionError("use working direction");
        if (a.due(50000) != null || b.due(50000) != null) throw new AssertionError("stale address");
        b.observe(phone, 52000, false);
        b.retry();
        if (!phone.equals(b.due(52001))) throw new AssertionError("manual retry");
        b.observe(tablet, 53000, false);
        if (!tablet.equals(b.due(58000))) throw new AssertionError("address changed");
        System.out.println("PASS hotspot timeout, reverse, cooldown, stale address, retry, changed network");
    }
}
