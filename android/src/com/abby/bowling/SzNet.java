package com.abby.bowling;

import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;

/**
 * v23 Party mode networking. Pure Java (no android.* imports) so it can be compiled and tested on a desktop JVM.
 *
 * The host phone runs a tiny WebSocket relay server on the local network (no internet, no cloud):
 *  - every other phone's WebView connects to ws://HOST_IP:PORT/  (a "client" connection, given a numeric id)
 *  - the host's own WebView connects to ws://127.0.0.1:PORT/host?k=SECRET  (the single "host" connection)
 *  - text from a client is forwarded to the host as "ID|text"; the host is told "ID|@open" and "ID|@close"
 *  - text from the host is "ID|text" (to one client) or "*|text" (to every client); "ID|@kick" closes that client
 * All game logic (seats, tokens, turns, scores) lives in the host page's JavaScript; this class only moves strings.
 * Discovery: a UDP responder on UDP_PORT answers "SZFIND <code>" with "SZHOST <code> <port>", and plain HTTP
 * GET /sz answers "SZ <code> <port>" (used by the subnet scan fallback when broadcasts are blocked).
 */
public class SzNet {
    public static final int BASE_PORT = 47823, UDP_PORT = 47820, MAX_MSG = 256 * 1024;
    private static final String GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

    private ServerSocket server;
    private DatagramSocket udp;
    private volatile boolean running;
    private volatile String code = "", secret = "";
    private int port;
    private final Map<Integer, Conn> clients = new ConcurrentHashMap<Integer, Conn>();
    private volatile Conn host;
    private int nextId = 1;
    private ScheduledExecutorService pinger;

    public synchronized int port() { return running ? port : 0; }
    public synchronized boolean running() { return running; }

    /** Start (or keep) the server. Returns the TCP port, or -1. Calling again while running just updates code/secret. */
    public synchronized int start(String code, String secret) {
        this.code = code == null ? "" : code;
        this.secret = secret == null ? "" : secret;
        if (running) return port;
        ServerSocket s = null;
        for (int p = BASE_PORT; p < BASE_PORT + 8 && s == null; p++) {
            try { s = new ServerSocket(); s.setReuseAddress(true); s.bind(new InetSocketAddress(p)); port = p; }
            catch (IOException e) { try { if (s != null) s.close(); } catch (IOException e2) {} s = null; }
        }
        if (s == null) return -1;
        server = s; running = true;
        Thread t = new Thread(new Runnable() { public void run() { acceptLoop(); } }, "sz-accept");
        t.setDaemon(true); t.start();
        try {
            udp = new DatagramSocket(null); udp.setReuseAddress(true); udp.setBroadcast(true); udp.bind(new InetSocketAddress(UDP_PORT));
            Thread u = new Thread(new Runnable() { public void run() { udpLoop(); } }, "sz-udp");
            u.setDaemon(true); u.start();
        } catch (IOException e) { udp = null; }
        pinger = Executors.newSingleThreadScheduledExecutor();
        pinger.scheduleAtFixedRate(new Runnable() { public void run() { pingAll(); } }, 4, 4, TimeUnit.SECONDS);
        return port;
    }

    public synchronized void stop() {
        running = false;
        try { if (server != null) server.close(); } catch (IOException e) {}
        if (udp != null) udp.close();
        if (pinger != null) pinger.shutdownNow();
        for (Conn c : new ArrayList<Conn>(clients.values())) c.close();
        clients.clear();
        if (host != null) host.close();
        host = null; server = null; udp = null;
    }

    private void acceptLoop() {
        ServerSocket s = server;
        while (running && s != null && !s.isClosed()) {
            try {
                final Socket c = s.accept();
                Thread t = new Thread(new Runnable() { public void run() { handle(c); } }, "sz-conn");
                t.setDaemon(true); t.start();
            } catch (IOException e) { /* closed */ }
        }
    }

    private void udpLoop() {
        DatagramSocket u = udp; byte[] buf = new byte[256];
        while (running && u != null && !u.isClosed()) {
            try {
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                u.receive(p);
                String m = new String(p.getData(), 0, p.getLength(), "UTF-8").trim();
                if (m.equals("SZFIND " + code) && code.length() > 0) {
                    byte[] r = ("SZHOST " + code + " " + port).getBytes("UTF-8");
                    u.send(new DatagramPacket(r, r.length, p.getAddress(), p.getPort()));
                }
            } catch (IOException e) { /* closed */ }
        }
    }

    private void pingAll() {
        // a protocol ping keeps dead sockets from lingering; the text heartbeat lets client pages notice a vanished host phone,
        // and it comes from Java so it keeps going even if the host page's timers are throttled in the background.
        boolean hasHost = host != null;
        for (Conn c : new ArrayList<Conn>(clients.values())) { c.ping(); c.send(hasHost ? "{\"t\":\"hb\"}" : "{\"t\":\"hostaway\"}"); }
        Conn h = host; if (h != null) h.ping();
    }

    // ------------------------------------------------------------------ connections
    final class Conn {
        final Socket sock; final OutputStream out; final int id; final boolean isHost; volatile boolean closed;
        Conn(Socket s, OutputStream o, int id, boolean h) { sock = s; out = o; this.id = id; isHost = h; }
        synchronized void frame(int op, byte[] data) throws IOException {
            if (closed) return;
            ByteArrayOutputStream b = new ByteArrayOutputStream(data.length + 10);
            b.write(0x80 | op);
            if (data.length < 126) b.write(data.length);
            else if (data.length < 65536) { b.write(126); b.write(data.length >> 8); b.write(data.length & 255); }
            else { b.write(127); for (int i = 7; i >= 0; i--) b.write(i > 3 ? 0 : (data.length >>> (8 * i)) & 255); }
            b.write(data);
            out.write(b.toByteArray()); out.flush();
        }
        void send(String t) { try { frame(1, t.getBytes("UTF-8")); } catch (IOException e) { close(); } }
        void ping() { try { frame(9, new byte[0]); } catch (IOException e) { close(); } }
        void close() {
            if (closed) return;
            try { frame(8, new byte[]{3, (byte) 232}); } catch (IOException e) {}
            closed = true;
            try { sock.close(); } catch (IOException e) {}
        }
    }

    private void handle(Socket s) {
        Conn me = null;
        try {
            s.setTcpNoDelay(true);
            s.setSoTimeout(15000);
            InputStream in = new BufferedInputStream(s.getInputStream());
            OutputStream out = s.getOutputStream();
            String head = readHead(in);
            if (head == null) { s.close(); return; }
            String[] lines = head.split("\r\n");
            String[] rl = lines[0].split(" ");
            String path = rl.length > 1 ? rl[1] : "/";
            String key = null; boolean upgrade = false;
            for (String l : lines) {
                int c = l.indexOf(':'); if (c < 0) continue;
                String k = l.substring(0, c).trim().toLowerCase(Locale.US), v = l.substring(c + 1).trim();
                if (k.equals("sec-websocket-key")) key = v;
                if (k.equals("upgrade") && v.toLowerCase(Locale.US).equals("websocket")) upgrade = true;
            }
            if (!upgrade || key == null) {
                String hostHdr = "";
                for (String l : lines) if (l.toLowerCase(Locale.US).startsWith("host:")) hostHdr = l.substring(5).trim();
                boolean sz = path.startsWith("/sz"), jp = path.startsWith("/j");
                String body = sz ? "SZ " + code + " " + port : jp ? joinPage(hostHdr) : "Strike Zone";
                byte[] bb = body.getBytes("UTF-8");
                out.write(("HTTP/1.1 " + (sz || jp ? "200 OK" : "404 Not Found") + "\r\nContent-Type: " + (jp ? "text/html; charset=utf-8" : "text/plain") + "\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: " + bb.length + "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                out.write(bb); out.flush(); s.close(); return;
            }
            String acc = b64(MessageDigest.getInstance("SHA-1").digest((key + GUID).getBytes("UTF-8")));
            out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n").getBytes("UTF-8"));
            out.flush();
            boolean wantHost = path.startsWith("/host") && secret.length() > 0 && path.contains("k=" + secret) && s.getInetAddress().isLoopbackAddress();
            int id;
            synchronized (this) { id = wantHost ? 0 : nextId++; }
            me = new Conn(s, out, id, wantHost);
            if (wantHost) {
                Conn old = host; host = me; if (old != null) old.close();
                for (Integer cid : new ArrayList<Integer>(clients.keySet())) me.send(cid + "|@open");
            } else {
                clients.put(id, me);
                Conn h = host; if (h != null) h.send(id + "|@open"); else me.send("{\"t\":\"hostaway\"}");
            }
            readLoop(in, me);
        } catch (Exception e) {
            /* drop */
        } finally {
            if (me != null) {
                me.close();
                if (me.isHost) { if (host == me) { host = null; for (Conn c : new ArrayList<Conn>(clients.values())) c.send("{\"t\":\"hostaway\"}"); } }
                else if (clients.remove(me.id) != null) { Conn h = host; if (h != null) h.send(me.id + "|@close"); }
            } else { try { s.close(); } catch (IOException e) {} }
        }
    }

    private void readLoop(InputStream in, Conn me) throws IOException {
        ByteArrayOutputStream msg = new ByteArrayOutputStream();
        while (running && !me.closed) {
            int b0 = in.read(); if (b0 < 0) return;
            int b1 = in.read(); if (b1 < 0) return;
            boolean fin = (b0 & 0x80) != 0; int op = b0 & 15; boolean masked = (b1 & 0x80) != 0;
            long len = b1 & 127;
            if (len == 126) len = (rd(in) << 8) | rd(in);
            else if (len == 127) { len = 0; for (int i = 0; i < 8; i++) len = (len << 8) | rd(in); }
            if (len > MAX_MSG) return;
            byte[] mask = new byte[4]; if (masked) readFully(in, mask);
            byte[] data = new byte[(int) len]; readFully(in, data);
            if (masked) for (int i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
            if (op == 8) return;
            if (op == 9) { me.frame(10, data); continue; }
            if (op == 10) continue;
            if (op == 1 || op == 2 || op == 0) {
                msg.write(data);
                if (msg.size() > MAX_MSG) return;
                if (!fin) continue;
                String t = new String(msg.toByteArray(), "UTF-8"); msg.reset();
                onText(me, t);
            }
        }
    }

    private void onText(Conn me, String t) {
        if (!me.isHost) { Conn h = host; if (h != null) h.send(me.id + "|" + t); else me.send("{\"t\":\"hostaway\"}"); return; }
        int bar = t.indexOf('|'); if (bar < 0) return;
        String to = t.substring(0, bar), body = t.substring(bar + 1);
        if (to.equals("*")) { for (Conn c : new ArrayList<Conn>(clients.values())) c.send(body); return; }
        try {
            Conn c = clients.get(Integer.parseInt(to));
            if (c == null) return;
            if (body.equals("@kick")) c.close(); else c.send(body);
        } catch (NumberFormatException e) {}
    }

    /** The page a phone's camera opens from the host's QR code (http://IP:PORT/j): a button that opens Strike Zone straight into this party. */
    String joinPage(String hostHdr) {
        String h = hostHdr.replaceAll("[^0-9.:]", ""); if (h.indexOf(':') > 0) h = h.substring(0, h.indexOf(':'));
        String q = "h=" + h + "&p=" + port + "&c=" + code.replaceAll("[^0-9]", "");
        String intent = "intent://join?" + q + "#Intent;scheme=strikezone;package=com.abby.bowling;end";
        return "<!doctype html><html><head><meta name=viewport content='width=device-width,initial-scale=1'><title>Strike Zone party</title>"
            + "<style>body{background:#07070d;color:#fff;font:18px sans-serif;text-align:center;padding:8vh 6vw}a{display:block;margin:6vh auto 3vh;padding:22px;border-radius:20px;"
            + "background:linear-gradient(#b9ff5a,#2fbf3a);color:#062006;font-weight:bold;font-size:24px;text-decoration:none;max-width:420px}b{font-size:44px;letter-spacing:10px;color:#b9ff5a}</style></head>"
            + "<body><h2>Strike Zone party</h2><a href='" + intent + "'>Open Strike Zone and join</a><p>Or open Strike Zone, tap Modes, then Party, then Join, and type this code:</p><b>" + code + "</b>"
            + "<p style='opacity:.6;font-size:14px'>The phones must be on the same Wi-Fi or hotspot.</p><script>setTimeout(function(){location.href=" + jsq(intent) + "},300)</script></body></html>";
    }
    private static String jsq(String s) { return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"; }

    private static int rd(InputStream in) throws IOException { int b = in.read(); if (b < 0) throw new EOFException(); return b; }
    private static void readFully(InputStream in, byte[] a) throws IOException { int o = 0; while (o < a.length) { int n = in.read(a, o, a.length - o); if (n < 0) throw new EOFException(); o += n; } }
    private static String readHead(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder(); int st = 0;
        while (sb.length() < 8192) {
            int c = in.read(); if (c < 0) return null; sb.append((char) c);
            st = (c == '\r' && (st == 0 || st == 2)) ? st + 1 : (c == '\n' && (st == 1 || st == 3)) ? st + 1 : 0;
            if (st == 4) return sb.toString();
        }
        return null;
    }
    static String b64(byte[] d) {
        String A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; StringBuilder s = new StringBuilder();
        for (int i = 0; i < d.length; i += 3) {
            int n = (d[i] & 255) << 16 | (i + 1 < d.length ? (d[i + 1] & 255) << 8 : 0) | (i + 2 < d.length ? (d[i + 2] & 255) : 0);
            s.append(A.charAt(n >> 18 & 63)).append(A.charAt(n >> 12 & 63)).append(i + 1 < d.length ? A.charAt(n >> 6 & 63) : '=').append(i + 2 < d.length ? A.charAt(n & 63) : '=');
        }
        return s.toString();
    }

    // ------------------------------------------------------------------ joining side helpers
    /** This device's private IPv4 addresses with prefix length, e.g. "192.168.1.23/24,10.0.0.5/24". */
    public static String localIps() {
        StringBuilder sb = new StringBuilder();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress a = ia.getAddress();
                    if (a instanceof Inet4Address && (a.isSiteLocalAddress() || a.isLinkLocalAddress())) {
                        if (sb.length() > 0) sb.append(',');
                        sb.append(a.getHostAddress()).append('/').append(ia.getNetworkPrefixLength());
                    }
                }
            }
        } catch (Exception e) {}
        return sb.toString();
    }

    /** Find the host for a 4-digit code: UDP broadcast first, then a /24 HTTP scan. Returns "ip:port" or "" (blocking, ~2-8 s). */
    public static String discover(String code, int udpMs) {
        String r = discoverUdp(code, udpMs, null);
        if (r.length() > 0) return r;
        return scan(code, null);
    }

    static String discoverUdp(String code, int ms, List<InetAddress> extra) {
        DatagramSocket s = null;
        try {
            s = new DatagramSocket(); s.setBroadcast(true); s.setSoTimeout(300);
            byte[] q = ("SZFIND " + code).getBytes("UTF-8");
            List<InetAddress> targets = new ArrayList<InetAddress>();
            targets.add(InetAddress.getByName("255.255.255.255"));
            try {
                for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!ni.isUp() || ni.isLoopback()) continue;
                    for (InterfaceAddress ia : ni.getInterfaceAddresses()) if (ia.getBroadcast() != null) targets.add(ia.getBroadcast());
                }
            } catch (Exception e) {}
            if (extra != null) targets.addAll(extra);
            long end = System.currentTimeMillis() + ms; byte[] buf = new byte[256]; long nextSend = 0;
            while (System.currentTimeMillis() < end) {
                if (System.currentTimeMillis() >= nextSend) {
                    for (InetAddress t : targets) { try { s.send(new DatagramPacket(q, q.length, t, UDP_PORT)); } catch (IOException e) {} }
                    nextSend = System.currentTimeMillis() + 700;
                }
                try {
                    DatagramPacket p = new DatagramPacket(buf, buf.length); s.receive(p);
                    String[] m = new String(p.getData(), 0, p.getLength(), "UTF-8").trim().split(" ");
                    if (m.length == 3 && m[0].equals("SZHOST") && m[1].equals(code)) return p.getAddress().getHostAddress() + ":" + m[2];
                } catch (SocketTimeoutException e) {}
            }
        } catch (IOException e) {
        } finally { if (s != null) s.close(); }
        return "";
    }

    /** Subnet scan fallback: ask every address in each local /24 for GET /sz on the first two ports. */
    static String scan(final String code, List<String> forceHosts) {
        List<String> hosts = new ArrayList<String>();
        if (forceHosts != null) hosts.addAll(forceHosts);
        else for (String a : localIps().split(",")) {
            if (a.length() == 0) continue;
            String ip = a.split("/")[0]; String pre = ip.substring(0, ip.lastIndexOf('.') + 1);
            for (int i = 1; i < 255; i++) if (!(pre + i).equals(ip)) hosts.add(pre + i);
        }
        if (hosts.isEmpty()) return "";
        ExecutorService ex = Executors.newFixedThreadPool(48);
        final CompletionService<String> cs = new ExecutorCompletionService<String>(ex);
        int n = 0;
        for (final String h : hosts) for (int pp = 0; pp < 2; pp++) {
            final int p = BASE_PORT + pp; n++;
            cs.submit(new Callable<String>() { public String call() { return probe(h, p, code); } });
        }
        String found = "";
        try {
            long end = System.currentTimeMillis() + 9000;
            for (int i = 0; i < n; i++) {
                Future<String> f = cs.poll(Math.max(1, end - System.currentTimeMillis()), TimeUnit.MILLISECONDS);
                if (f == null) break;
                String r = f.get(); if (r.length() > 0) { found = r; break; }
            }
        } catch (Exception e) {}
        ex.shutdownNow();
        return found;
    }

    static String probe(String h, int p, String code) {
        Socket s = new Socket();
        try {
            s.connect(new InetSocketAddress(h, p), 400); s.setSoTimeout(800);
            s.getOutputStream().write(("GET /sz HTTP/1.1\r\nHost: " + h + "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
            BufferedReader r = new BufferedReader(new InputStreamReader(s.getInputStream(), "UTF-8"));
            String l, last = "";
            while ((l = r.readLine()) != null) last = l;
            String[] m = last.trim().split(" ");
            if (m.length == 3 && m[0].equals("SZ") && m[1].equals(code)) return h + ":" + m[2];
        } catch (IOException e) {
        } finally { try { s.close(); } catch (IOException e) {} }
        return "";
    }

    /** Desktop test entry: java com.abby.bowling.SzNet serve CODE SECRET  |  find CODE [host,host]  */
    public static void main(String[] a) throws Exception {
        if (a.length > 0 && a[0].equals("serve")) {
            SzNet n = new SzNet(); int p = n.start(a[1], a[2]);
            System.out.println("PORT " + p + " udp=" + (n.udp != null)); System.out.flush();
            BufferedReader r = new BufferedReader(new InputStreamReader(System.in));
            String l; while ((l = r.readLine()) != null) { if (l.equals("stop")) { n.stop(); System.out.println("STOPPED"); } else if (l.startsWith("start ")) { System.out.println("PORT " + n.start(l.split(" ")[1], a[2])); } System.out.flush(); }
            Thread.sleep(Long.MAX_VALUE);
        } else if (a.length > 0 && a[0].equals("find")) {
            List<InetAddress> ex = new ArrayList<InetAddress>(); ex.add(InetAddress.getByName("127.0.0.1"));
            long t0 = System.currentTimeMillis();
            System.out.println("UDP " + discoverUdp(a[1], 1500, ex) + " in " + (System.currentTimeMillis() - t0) + "ms");
            t0 = System.currentTimeMillis();
            List<String> hs = a.length > 2 ? Arrays.asList(a[2].split(",")) : null;
            System.out.println("SCAN " + scan(a[1], hs) + " in " + (System.currentTimeMillis() - t0) + "ms");
            System.out.println("IPS " + localIps());
        }
    }
}
