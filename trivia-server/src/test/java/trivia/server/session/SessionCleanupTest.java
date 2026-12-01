package trivia.server.session;

import org.junit.jupiter.api.Test;
import trivia.shared.api.ClientSession;
import trivia.shared.protocol.Message;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SessionCleanupTest {
    @Test
    void concurrentRequestsDelegateDisconnectOnlyOnce() throws Exception {
        SessionRegistry registry = new SessionRegistry();
        TestSession session = new TestSession("cleanup");
        registry.trackTransport(session);
        AtomicInteger disconnectCalls = new AtomicInteger();
        SessionCleanup cleanup = new SessionCleanup(session, registry, (client, reason) -> {
            disconnectCalls.incrementAndGet();
            client.close();
            registry.untrackTransport(client);
        });

        int callerCount = 8;
        CountDownLatch ready = new CountDownLatch(callerCount);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService workers = Executors.newFixedThreadPool(callerCount);
        try {
            for (int i = 0; i < callerCount; i++) {
                workers.submit(() -> {
                    ready.countDown();
                    try {
                        start.await();
                    } catch (InterruptedException exception) {
                        Thread.currentThread().interrupt();
                        return;
                    }
                    cleanup.closeQuietly();
                });
            }
            assertTrue(ready.await(2, TimeUnit.SECONDS));
            start.countDown();
        } finally {
            start.countDown();
            workers.shutdown();
            assertTrue(workers.awaitTermination(2, TimeUnit.SECONDS));
        }

        assertTrue(cleanup.isCleaned());
        assertEquals(1, disconnectCalls.get());
        assertFalse(session.isOpen());
        assertTrue(registry.liveTransports().isEmpty());
        assertFalse(cleanup.closeQuietly());
    }

    @Test
    void disconnectHandlerExceptionDoesNotEscapeOrRepeat() {
        SessionRegistry registry = new SessionRegistry();
        TestSession session = new TestSession("exception");
        registry.trackTransport(session);
        AtomicInteger disconnectCalls = new AtomicInteger();
        SessionCleanup cleanup = new SessionCleanup(session, registry, (client, reason) -> {
            disconnectCalls.incrementAndGet();
            throw new IllegalStateException("simulated disconnect failure");
        });

        assertFalse(cleanup.closeQuietly());
        assertFalse(cleanup.closeQuietly());
        assertEquals(1, disconnectCalls.get());
        assertFalse(session.isOpen());
        assertTrue(registry.liveTransports().isEmpty());
    }

    @Test
    void staleTransportDoesNotDispatchCleanupForReplacement() {
        SessionRegistry registry = new SessionRegistry();
        TestSession oldSession = new TestSession("reconnected");
        oldSession.playerId = "player-cleanup";
        registry.trackTransport(oldSession);
        PlayerSessionRecord record = registry.registerNew("player-cleanup", "Player", oldSession);

        TestSession replacement = new TestSession("replacement");
        replacement.playerId = "player-cleanup";
        registry.trackTransport(replacement);
        record.setTransport(replacement);

        AtomicInteger disconnectCalls = new AtomicInteger();
        SessionCleanup cleanup = new SessionCleanup(
                oldSession, registry, (client, reason) -> disconnectCalls.incrementAndGet());

        assertFalse(cleanup.closeQuietly());
        assertEquals(0, disconnectCalls.get());
        assertFalse(oldSession.isOpen());
        assertTrue(replacement.isOpen());
        assertFalse(registry.liveTransports().contains(oldSession));
        assertTrue(registry.liveTransports().contains(replacement));
    }

    private static final class TestSession implements ClientSession {
        private final String connectionId;
        private volatile String playerId;
        private volatile boolean open = true;

        private TestSession(String connectionId) {
            this.connectionId = connectionId;
        }

        @Override public String getConnectionId() { return connectionId; }
        @Override public String getPlayerId() { return playerId; }
        @Override public String getPlayerName() { return "Player"; }
        @Override public void setPlayerId(String playerId) { this.playerId = playerId; }
        @Override public void setPlayerName(String playerName) { }
        @Override public String getRoomId() { return null; }
        @Override public void setRoomId(String roomId) { }
        @Override public void send(Message message) { }
        @Override public boolean isOpen() { return open; }
        @Override public void close() { open = false; }
        @Override public void touchHeartbeat() { }
        @Override public long getLastHeartbeatMs() { return System.currentTimeMillis(); }
    }
}
