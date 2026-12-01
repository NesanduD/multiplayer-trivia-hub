package trivia.server.session;

import trivia.server.config.ServerConfig;
import trivia.server.room.RoomManager;
import trivia.shared.api.ClientSession;
import trivia.shared.protocol.Message;

import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/** No-port demonstration of the application's existing heartbeat and disconnect flow. */
public final class ConnectionMonitoringDemo {
    private ConnectionMonitoringDemo() {
    }

    public static void main(String[] args) throws InterruptedException {
        ServerConfig config = new ServerConfig.Builder()
                .heartbeatIntervalMs(100)
                .heartbeatTimeoutMs(200)
                .sessionRecoverWindowMs(500)
                .build();
        RoomManager roomManager = new RoomManager(null, config);
        DemoSession session = new DemoSession();
        try {
            roomManager.trackTransport(session);
            session.lastHeartbeatMs = System.currentTimeMillis() - 1_000;
            System.out.println("Tracked connection: " + session.getConnectionId());
            System.out.println("Waiting for the existing HeartbeatMonitor timeout...");

            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(3);
            while (roomManager.getSessionRegistry().liveTransports().contains(session)
                    && System.nanoTime() < deadline) {
                Thread.sleep(25);
            }
            if (roomManager.getSessionRegistry().liveTransports().contains(session)) {
                throw new IllegalStateException("Existing disconnect flow did not untrack the session");
            }

            session.close();
            session.close();
            System.out.println("Closed: " + !session.isOpen()
                    + " (repeated close is harmless)");
            System.out.println("Remaining tracked transports: "
                    + roomManager.getSessionRegistry().liveTransports().size());
            System.out.println("Demonstration complete; no network ports were opened.");
        } finally {
            roomManager.shutdown();
        }
    }

    private static final class DemoSession implements ClientSession {
        private final String connectionId = "demo-" + System.nanoTime();
        private final AtomicBoolean open = new AtomicBoolean(true);
        private volatile long lastHeartbeatMs = System.currentTimeMillis();

        @Override public String getConnectionId() { return connectionId; }
        @Override public String getPlayerId() { return null; }
        @Override public String getPlayerName() { return "Demo"; }
        @Override public void setPlayerId(String playerId) { }
        @Override public void setPlayerName(String playerName) { }
        @Override public String getRoomId() { return null; }
        @Override public void setRoomId(String roomId) { }
        @Override public void send(Message message) { }
        @Override public boolean isOpen() { return open.get(); }
        @Override public void close() { open.compareAndSet(true, false); }
        @Override public void touchHeartbeat() { lastHeartbeatMs = System.currentTimeMillis(); }
        @Override public long getLastHeartbeatMs() { return lastHeartbeatMs; }
    }
}
