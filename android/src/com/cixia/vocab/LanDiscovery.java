package com.cixia.vocab;

import org.json.JSONArray;
import org.json.JSONObject;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/** 只在用户打开同步页或主动重试时，短暂查询同一局域网内的词匣服务。 */
final class LanDiscovery {
    static String find() throws Exception {
        JSONArray results = new JSONArray();
        Set<String> seen = new HashSet<>();
        byte[] query = "CIXIA_DISCOVER_V1".getBytes(StandardCharsets.UTF_8);
        try (DatagramSocket socket = new DatagramSocket()) {
            socket.setBroadcast(true);
            Set<InetAddress> broadcasts = new HashSet<>();
            broadcasts.add(InetAddress.getByName("255.255.255.255"));
            for (NetworkInterface net : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!net.isUp() || net.isLoopback()) continue;
                for (InterfaceAddress ia : net.getInterfaceAddresses()) {
                    if (ia.getBroadcast() != null) broadcasts.add(ia.getBroadcast());
                }
            }
            for (InetAddress dest : broadcasts) {
                try { socket.send(new DatagramPacket(query, query.length, dest, 5178)); }
                catch (java.io.IOException ignored) { /* 某些网络禁止广播，仍可手动配对 */ }
            }
            long end = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(1500);
            byte[] buf = new byte[1024];
            while (System.nanoTime() < end && results.length() < 24) {
                socket.setSoTimeout((int) Math.max(1, TimeUnit.NANOSECONDS.toMillis(end - System.nanoTime())));
                DatagramPacket reply = new DatagramPacket(buf, buf.length);
                try { socket.receive(reply); } catch (SocketTimeoutException done) { break; }
                if (reply.getPort() != 5178 || !reply.getAddress().isSiteLocalAddress()) continue;
                try {
                    JSONObject info = new JSONObject(new String(buf, 0, reply.getLength(), StandardCharsets.UTF_8));
                    int port = info.optInt("port");
                    String id = info.optString("id");
                    if (!"cixia".equals(info.optString("app")) || info.optInt("protocol") != 1 ||
                            port < 1 || port > 65535 || id.isEmpty() || !seen.add(id)) continue;
                    results.put(new JSONObject().put("id", id).put("name", info.optString("name"))
                            .put("base", "http://" + reply.getAddress().getHostAddress() + ":" + port));
                } catch (org.json.JSONException ignored) { /* 忽略非词匣应答 */ }
            }
        }
        return results.toString();
    }
}
