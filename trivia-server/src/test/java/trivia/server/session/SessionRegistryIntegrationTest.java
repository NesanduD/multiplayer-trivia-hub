package trivia.server.session;

import org.junit.jupiter.api.Test;
import trivia.shared.api.ClientSession;
import trivia.shared.protocol.Message;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SessionRegistryIntegrationTest {
    @Test
    void existingRegistryApisUntrackTransportAndPreserveRecoverablePlayerAndRoomBinding() {
        SessionRegistry registry = new SessionRegistry();
        TestSession session = new TestSession("registry-1");
        session.playerId = "player-registry";
        session.roomId = "room-05";
        registry.trackTransport(session);
        PlayerSessionRecord record = registry.registerNew(
                session.playerId, "Player", session);
        record.setRoomId(session.roomId);
        session.close();
        registry.untrackTransport(session);
        record.markDisconnected();

        assertTrue(registry.liveTransports().isEmpty());
        assertSame(record, registry.findByPlayerId(session.playerId).orElseThrow());
        assertEquals("room-05", record.getRoomId());
        assertTrue(record.getDisconnectedAtMs() > 0);
        assertFalse(record.isConnected());
    }

    @Test
    void explicitRegistryRemovalRemovesLogicalPlayerAndTransportBinding() {
        SessionRegistry registry = new SessionRegistry();
        TestSession session = new TestSession("registry-2");
        session.playerId = "player-remove";
        registry.trackTransport(session);
        registry.registerNew(session.playerId, "RemoveMe", session);

        registry.untrackTransport(session);
        registry.remove(session.playerId);

        assertTrue(registry.liveTransports().isEmpty());
        assertTrue(registry.findByPlayerId(session.playerId).isEmpty());
        assertEquals(0, registry.playerCount());
    }

    private static final class TestSession implements ClientSession {
        private final String connectionId;
        private volatile String playerId;
        private volatile String roomId;
        private volatile long lastHeartbeatMs = System.currentTimeMillis();
        private volatile boolean closed;

        private TestSession(String connectionId) {
            this.connectionId = connectionId;
        }

        @Override public String getConnectionId() { return connectionId; }
        @Override public String getPlayerId() { return playerId; }
        @Override public String getPlayerName() { return "Player"; }
        @Override public void setPlayerId(String playerId) { this.playerId = playerId; }
        @Override public void setPlayerName(String playerName) { }
        @Override public String getRoomId() { return roomId; }
        @Override public void setRoomId(String roomId) { this.roomId = roomId; }
        @Override public void send(Message message) { }
        @Override public boolean isOpen() { return !closed; }
        @Override public void close() { closed = true; }
        @Override public void touchHeartbeat() { lastHeartbeatMs = System.currentTimeMillis(); }
        @Override public long getLastHeartbeatMs() { return lastHeartbeatMs; }
    }
}
