package trivia.server.session;

import trivia.server.config.ServerConfig;
import trivia.shared.api.ClientSession;

import java.util.Collections;
import java.util.Map;
import java.util.WeakHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Optional named facade over the application's existing HeartbeatMonitor.
 *
 * This class does not implement a second scan loop. It must not be started beside
 * the HeartbeatMonitor already owned by RoomManager.
 */
public final class ConnectionMonitor implements AutoCloseable {
    public static final long DEFAULT_INACTIVITY_TIMEOUT_MILLIS = 30_000L;
    private static final Logger LOG = Logger.getLogger(ConnectionMonitor.class.getName());

    private final ScheduledExecutorService scheduler;
    private final HeartbeatMonitor heartbeatMonitor;
    private final long inactivityTimeoutMillis;
    private final AtomicBoolean started = new AtomicBoolean();
    private final AtomicBoolean closed = new AtomicBoolean();
    private final Map<ClientSession, Boolean> timeoutProcessed =
            Collections.synchronizedMap(new WeakHashMap<>());

    public ConnectionMonitor(SessionRegistry registry,
                             BiConsumer<ClientSession, String> disconnectHandler,
                             Runnable recoveryExpirySweep) {
        this(registry, defaultConfig(), disconnectHandler, recoveryExpirySweep);
    }

    public ConnectionMonitor(SessionRegistry registry,
                             ServerConfig config,
                             BiConsumer<ClientSession, String> disconnectHandler,
                             Runnable recoveryExpirySweep) {
        if (registry == null || config == null || disconnectHandler == null
                || recoveryExpirySweep == null) {
            throw new NullPointerException("Monitor dependencies must not be null");
        }
        scheduler = Executors.newSingleThreadScheduledExecutor(task -> {
            Thread thread = new Thread(task, "connection-monitor");
            thread.setDaemon(true);
            return thread;
        });
        inactivityTimeoutMillis = config.heartbeatTimeoutMs();
        heartbeatMonitor = new HeartbeatMonitor(
                registry,
                config,
                scheduler,
                (session, reason) -> {
                    if (timeoutProcessed.putIfAbsent(session, Boolean.TRUE) != null) {
                        return;
                    }
                    try {
                        new SessionCleanup(session, registry, disconnectHandler)
                                .closeQuietly(reason);
                    } catch (RuntimeException exception) {
                        LOG.log(Level.WARNING,
                                "Inactivity cleanup failed for connection "
                                        + session.getConnectionId(),
                                exception);
                    }
                },
                recoveryExpirySweep);
    }

    public void start() {
        if (closed.get()) {
            throw new IllegalStateException("Connection monitor is already closed");
        }
        if (started.compareAndSet(false, true)) {
            heartbeatMonitor.start();
        }
    }

    public long getInactivityTimeoutMillis() {
        return inactivityTimeoutMillis;
    }

    @Override
    public void close() {
        if (!closed.compareAndSet(false, true)) {
            return;
        }
        heartbeatMonitor.close();
        scheduler.shutdown();
    }

    public boolean isShutdown() {
        return scheduler.isShutdown();
    }

    private static ServerConfig defaultConfig() {
        return new ServerConfig.Builder()
                .heartbeatIntervalMs(1_000L)
                .heartbeatTimeoutMs(DEFAULT_INACTIVITY_TIMEOUT_MILLIS)
                .build();
    }
}
