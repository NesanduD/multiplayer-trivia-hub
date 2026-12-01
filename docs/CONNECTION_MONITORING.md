# Connection Monitoring & Idempotent Session Cleanup

## Contribution summary

The application already has a running `HeartbeatMonitor` and disconnect lifecycle.
The new classes are opt-in adapters over those existing services; they are not started
by application startup and must not run beside the `RoomManager` monitor.

## Existing implementation reused

- `trivia-server/src/main/java/trivia/server/session/HeartbeatMonitor.java`
  periodically checks registered transports using `ClientSession` heartbeat timestamps.
- `trivia-server/src/main/java/trivia/server/session/SessionRegistry.java`
  tracks/untracks transports and looks up/removes logical player records.
- `trivia-server/src/main/java/trivia/server/room/RoomManager.java`
  starts the existing monitor and routes timeout/disconnect events through its
  recoverable-session policy.
- `trivia-server/src/main/java/trivia/server/nio/ClientSessionImpl.java`
  provides idempotent close and selection-key/channel closure.
- `trivia-server/src/main/java/trivia/server/room/GameRoom.java`
  owns room player deregistration.

## New files

- `trivia-server/src/main/java/trivia/server/session/ConnectionMonitor.java`
- `trivia-server/src/main/java/trivia/server/session/SessionCleanup.java`
- `trivia-server/src/main/java/trivia/server/session/ConnectionMonitoringDemo.java`
- `trivia-server/src/test/java/trivia/server/session/ConnectionMonitorTest.java`
- `trivia-server/src/test/java/trivia/server/session/SessionCleanupTest.java`
- `trivia-server/src/test/java/trivia/server/session/SessionRegistryIntegrationTest.java`
- `docs/CONNECTION_MONITORING.md`

`SessionRegistry.java` was reused and not duplicated or modified.

## Adapter behavior

- `ConnectionMonitor` delegates scheduled scans to the existing `HeartbeatMonitor`.
  Its no-config constructor uses a 30-second heartbeat timeout; a supplied
  `ServerConfig` can override that timeout. `HeartbeatMonitor` remains the only scan
  implementation. The adapter owns a single-thread scheduler, cancels its task, and
  shuts that scheduler down when closed.
- A weak-key set suppresses duplicate timeout callbacks for the same live transport
  without retaining disconnected sessions.
- On timeout, the monitor creates a `SessionCleanup` that uses an atomic
  `compareAndSet(false, true)` guard and checks that a player's current record still
  points to the same transport.
- `SessionCleanup` delegates the disconnect to the provided handler, typically
  `RoomManager.dispatchDisconnect`. That existing path closes through `ClientSession`,
  untracks the exact transport, and applies the room/reconnection policy. The adapter
  does not duplicate socket or `SelectionKey` operations.

## Existing lifecycle flow

1. `NioGameServer` accepts a transport and registers it with `RoomManager`.
2. `SessionRegistry.trackTransport` records it and updates its heartbeat.
3. `HeartbeatMonitor` periodically checks the timestamp against the configured timeout.
4. On timeout, `RoomManager` dispatches disconnect handling. Existing policy retains
   recoverable players or removes non-recoverable players and their room seats.
5. The transport's `close()` implementation owns transport-specific closure; the NIO
   implementation cancels its selection key and closes its socket.

The adapters can replace the existing monitor at an approved integration point, but
must not be run alongside it.

## Demonstration and real-network verification

From the repository root in PowerShell:

```powershell
mvn -pl trivia-server -am test-compile
java -cp "trivia-server\target\classes;trivia-shared\target\classes" trivia.server.session.ConnectionMonitoringDemo
```

The standalone demo uses an in-memory transport and opens no network ports. It illustrates
the existing `RoomManager` and `HeartbeatMonitor` behavior; it is not evidence of socket
behavior. `ConnectionMonitorTest` also opens a loopback socket on an OS-assigned
port and verifies that timeout cleanup closes the actual NIO channel and cancels its key.
For the full existing TCP disconnect/reconnect flow, run:

```powershell
mvn -pl trivia-server -am "-Dtest=HeartbeatAndResumeTest" "-Dsurefire.failIfNoSpecifiedTests=false" test
```

The new adapter is not wired to the live server. Wiring it in requires changing the
existing `RoomManager` to replace its current `HeartbeatMonitor`, route its timeout
callback through `SessionCleanup`, and close the adapter during shutdown. No existing
file was modified to do this.

## Run focused tests

```powershell
mvn -pl trivia-server -am "-Dtest=ConnectionMonitorTest,SessionCleanupTest,SessionRegistryIntegrationTest" "-Dsurefire.failIfNoSpecifiedTests=false" test
```

Tests cover active/inactive heartbeat handling, duplicate timeout suppression, scheduler
shutdown, concurrent/idempotent cleanup dispatch, replacement-transport safety, transport
untracking, player-record retention for recovery, and explicit registry removal.

## Two-minute presentation script

1. “The project already has a `HeartbeatMonitor`, a concurrent `SessionRegistry`, and a
   disconnect path in `RoomManager`.”
2. “My `ConnectionMonitor` is an opt-in facade that delegates its scheduled work to the
   existing monitor. Its default timeout is 30 seconds; it does not add a competing scan
   loop.”
3. “On timeout, `SessionCleanup` uses an atomic compare-and-set and verifies that the
   session is still the player's current transport.”
4. “It then delegates to the existing disconnect handler. The NIO session owns channel
   closure and key cancellation, while `RoomManager` owns recovery and room policy.”
5. “The adapter is not wired into startup because the application already starts its own
   heartbeat monitor. Replacing that monitor requires an approved change to `RoomManager`.”
6. “Unit tests exercise the adapters, and the existing `HeartbeatAndResumeTest` exercises
   the real TCP disconnect and reconnection behavior.”

## Viva questions and answers

**Why does the new monitor delegate instead of implementing another scheduler loop?**  
The application already has `HeartbeatMonitor`. Delegation reuses its scan logic and
avoids competing timeout loops.

**What does `ConnectionMonitor` add?**  
An opt-in name/configuration facade, a 30-second default timeout, per-transport duplicate
suppression, and a cleanup callback into the existing lifecycle.

**How does the server protect reconnectable sessions?**  
`RoomManager` decides whether a disconnect is soft/recoverable or a hard removal. A
temporary transport loss does not automatically erase the player's logical session.

**Where does NIO close its key and channel?**  
The existing NIO session's `close()` implementation cancels its `SelectionKey` and
closes its `SocketChannel`; the new wrapper does not duplicate that code.

**Why use an in-memory demo?**  
It provides a quick, no-port illustration. The socket-based integration test is the
evidence for real TCP behavior.
