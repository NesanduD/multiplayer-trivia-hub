package trivia.server.session;

import trivia.shared.api.ClientSession;

import java.util.Objects;
import java.util.function.BiConsumer;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * At-most-once adapter that delegates transport and room policy to the existing
 * disconnect lifecycle (normally RoomManager.dispatchDisconnect).
 */
public final class SessionCleanup {
    private static final Logger LOG = Logger.getLogger(SessionCleanup.class.getName());

    private final ClientSession session;
    private final SessionRegistry registry;
    private final BiConsumer<ClientSession, String> disconnectHandler;
    private final AtomicBoolean cleaned = new AtomicBoolean(false);

    public SessionCleanup(ClientSession session,
                         SessionRegistry registry,
                         BiConsumer<ClientSession, String> disconnectHandler) {
        this.session = Objects.requireNonNull(session, "session");
        this.registry = Objects.requireNonNull(registry, "registry");
        this.disconnectHandler = Objects.requireNonNull(disconnectHandler, "disconnectHandler");
    }

    public boolean closeQuietly() {
        return closeQuietly("DISCONNECT");
    }

    /**
     * Delegates resource closure, registry removal, and room policy to the existing
     * disconnect handler. A stale transport cannot tear down its replacement.
     */
    public boolean closeQuietly(String reason) {
        if (!cleaned.compareAndSet(false, true)) {
            return false;
        }
        if (!isCurrentTransport()) {
            closeTransportFallback();
            return false;
        }
        try {
            disconnectHandler.accept(session, reason);
            return true;
        } catch (RuntimeException exception) {
            LOG.log(Level.WARNING,
                    "Disconnect handling failed for connection " + session.getConnectionId(),
                    exception);
            closeTransportFallback();
            return false;
        }
    }

    public boolean isCleaned() {
        return cleaned.get();
    }

    private boolean isCurrentTransport() {
        String playerId = session.getPlayerId();
        if (playerId != null) {
            return registry.findByPlayerId(playerId)
                    .map(record -> record.getTransport() == session)
                    .orElse(false);
        }
        return registry.liveTransports().stream().anyMatch(transport -> transport == session);
    }

    private void closeTransportFallback() {
        try {
            session.close();
        } catch (RuntimeException exception) {
            LOG.log(Level.WARNING,
                    "Fallback transport close failed for connection " + session.getConnectionId(),
                    exception);
        }
        try {
            registry.untrackTransport(session);
        } catch (RuntimeException exception) {
            LOG.log(Level.WARNING,
                    "Fallback transport untracking failed for connection "
                            + session.getConnectionId(),
                    exception);
        }
    }
}
