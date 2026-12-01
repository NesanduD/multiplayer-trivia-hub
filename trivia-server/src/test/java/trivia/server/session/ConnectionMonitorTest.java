package trivia.server.session;

import org.junit.jupiter.api.Test;
import trivia.server.config.ServerConfig;
import trivia.server.nio.ClientSessionImpl;
import trivia.shared.api.ClientSession;
import trivia.shared.protocol.Message;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.channels.SelectionKey;
import java.nio.channels.Selector;
import java.nio.channels.ServerSocketChannel;
import java.nio.channels.SocketChannel;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ConnectionMonitorTest {
    @Test
    void defaultTimeoutIsThirtySeconds() {
        try (ConnectionMonitor monitor = new ConnectionMonitor(
                new SessionRegistry(), (session, reason) -> { }, () -> { })) {
            assertEquals(30_000L, monitor.getInactivityTimeoutMillis());
        }
    }

    @Test
    void adapterUsesExistingHeartbeatMonitorAndCleansInactiveTransportOnce() throws Exception {
        SessionRegistry registry = new SessionRegistry();
        TestSession active = new TestSession("active");
        TestSession inactive = new TestSession("inactive");
        registry.trackTransport(active);
        registry.trackTransport(inactive);
        inactive.lastHeartbeatMs = System.currentTimeMillis() - 1_000;

        ServerConfig config = new ServerConfig.Builder()
                .heartbeatIntervalMs(100)
                .heartbeatTimeoutMs(200)
                .build();
        AtomicInteger timeouts = new AtomicInteger();
        CountDownLatch timeout = new CountDownLatch(1);
        ConnectionMonitor monitor = new ConnectionMonitor(
                registry,
                config,
                (session, reason) -> {
                    assertEquals("HEARTBEAT_TIMEOUT", reason);
                    timeouts.incrementAndGet();
                    session.close();
                    registry.untrackTransport(session);
                    timeout.countDown();
                },
                () -> { });
        assertEquals(200L, monitor.getInactivityTimeoutMillis());
        assertEquals(30_000L, ConnectionMonitor.DEFAULT_INACTIVITY_TIMEOUT_MILLIS);
        try (monitor) {
            monitor.start();
            monitor.start();
            assertTrue(timeout.await(2, TimeUnit.SECONDS));
            assertEquals(1, timeouts.get());
            assertFalse(active.closed);
            assertTrue(inactive.closed);
        }
        assertTrue(monitor.isShutdown());
    }

    @Test
    void timeoutClosesActualNioSocketAndCancelsItsKey() throws Exception {
        try (ServerSocketChannel listener = ServerSocketChannel.open();
             SocketChannel client = SocketChannel.open();
             Selector selector = Selector.open()) {
            listener.bind(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0));
            client.connect(listener.getLocalAddress());

            try (SocketChannel serverSide = listener.accept()) {
                serverSide.configureBlocking(false);
                SelectionKey key = serverSide.register(selector, SelectionKey.OP_READ);
                ClientSessionImpl session = new ClientSessionImpl(serverSide, key);
                SessionRegistry registry = new SessionRegistry();
                registry.trackTransport(session);

                ServerConfig config = new ServerConfig.Builder()
                        .heartbeatIntervalMs(50)
                        .heartbeatTimeoutMs(150)
                        .build();
                CountDownLatch timeout = new CountDownLatch(1);
                SessionCleanup cleanup = new SessionCleanup(session, registry, (transport, reason) -> {
                    transport.close();
                    registry.untrackTransport(transport);
                    timeout.countDown();
                });
                try (ConnectionMonitor monitor = new ConnectionMonitor(
                        registry, config, (transport, reason) -> cleanup.closeQuietly(reason), () -> { })) {
                    monitor.start();
                    assertTrue(timeout.await(3, TimeUnit.SECONDS));
                }

                assertFalse(session.isOpen());
                assertFalse(key.isValid());
                assertTrue(registry.liveTransports().isEmpty());
                assertEquals(-1, client.read(ByteBuffer.allocate(1)));
            }
        }
    }

    private static final class TestSession implements ClientSession {
        private final String connectionId;
        private volatile long lastHeartbeatMs = System.currentTimeMillis();
        private volatile boolean closed;

        private TestSession(String connectionId) {
            this.connectionId = connectionId;
        }

        @Override public String getConnectionId() { return connectionId; }
        @Override public String getPlayerId() { return null; }
        @Override public String getPlayerName() { return null; }
        @Override public void setPlayerId(String playerId) { }
        @Override public void setPlayerName(String playerName) { }
        @Override public String getRoomId() { return null; }
        @Override public void setRoomId(String roomId) { }
        @Override public void send(Message message) { }
        @Override public boolean isOpen() { return !closed; }
        @Override public void close() { closed = true; }
        @Override public void touchHeartbeat() { lastHeartbeatMs = System.currentTimeMillis(); }
        @Override public long getLastHeartbeatMs() { return lastHeartbeatMs; }
    }
}
