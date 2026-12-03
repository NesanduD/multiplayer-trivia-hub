(() => {
  const $ = (id) => document.getElementById(id);
  const els = {
    playerName: $("playerName"),
    connectBtn: $("connectBtn"),
    disconnectBtn: $("disconnectBtn"),
    statusPill: $("statusPill"),
    rttPill: $("rttPill"),
    serverInfo: $("serverInfo"),
    roomList: $("roomList"),
    roomName: $("roomName"),
    joinCode: $("joinCode"),
    joinCodeBtn: $("joinCodeBtn"),
    createRoomBtn: $("createRoomBtn"),
    refreshRoomsBtn: $("refreshRoomsBtn"),
    refreshPlayersBtn: $("refreshPlayersBtn"),
    playerList: $("playerList"),
    statsBtn: $("statsBtn"),
    statsBox: $("statsBox"),
    historyBox: $("historyBox"),
    welcomeView: $("welcomeView"),
    lobbyView: $("lobbyView"),
    gameView: $("gameView"),
    roomTitle: $("roomTitle"),
    roomStatus: $("roomStatus"),
    roomCodeLabel: $("roomCodeLabel"),
    playerChips: $("playerChips"),
    timer: $("timer"),
    timerText: $("timerText"),
    timerArc: $("timerArc"),
    timerBar: $("timerBar"),
    startBtn: $("startBtn"),
    leaveBtn: $("leaveBtn"),
    copyInviteBtn: $("copyInviteBtn"),
    questionText: $("questionText"),
    questionMeta: $("questionMeta"),
    options: $("options"),
    answerFeedback: $("answerFeedback"),
    scoreList: $("scoreList"),
    chatLog: $("chatLog"),
    chatInput: $("chatInput"),
    chatSendBtn: $("chatSendBtn"),
    conceptGrid: $("conceptGrid"),
    protocolLog: $("protocolLog"),
    serviceMap: $("serviceMap"),
    pingBtn: $("pingBtn"),
    refreshLabBtn: $("refreshLabBtn"),
    heroStatus: $("heroStatus"),
    heroMeta: $("heroMeta"),
    liveBadge: $("liveBadge"),
    steps: $("steps"),
    fxHost: $("fxHost"),
    resultsOverlay: $("resultsOverlay"),
    resultsTitle: $("resultsTitle"),
    resultsSubtitle: $("resultsSubtitle"),
    resultsBoard: $("resultsBoard"),
    resultsPlayAgainBtn: $("resultsPlayAgainBtn"),
    resultsCloseBtn: $("resultsCloseBtn"),
  };

  const RING = 97.4;
  let ws = null;
  let wsUrl = `ws://${location.hostname}:5001`;
  let serverInfo = null;
  let playerId = null;
  let playerName = null;
  let sessionToken = sessionStorage.getItem("triviaSessionToken") || null;
  let heartbeatIntervalMs = 5000;
  let currentRoomId = null;
  let currentQIndex = -1;
  let selectedOption = null;
  let endsAt = null;
  let questionStartedAt = null;
  let questionDuration = 15000;
  let timerHandle = null;
  let pingHandle = null;
  let roomRefreshHandle = null;
  let intentionalClose = false;
  let resumeAttempts = 0;
  const protocolLines = [];

  function toast(text, bad = false) {
    const el = document.createElement("div");
    el.className = "toast" + (bad ? " bad" : "");
    el.textContent = text;
    $("toastHost").appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  function setStatus(text, kind = "offline") {
    els.statusPill.textContent = text;
    els.statusPill.className = "status-pill " + kind;
  }

  function setStep(n) {
    if (!els.steps) return;
    [...els.steps.children].forEach((li) => {
      const step = Number(li.dataset.step);
      li.classList.toggle("active", step === n);
    });
  }

  function setLobbyActions(enabled) {
    els.createRoomBtn.disabled = !enabled;
    els.joinCodeBtn.disabled = !enabled;
    els.refreshRoomsBtn.disabled = !enabled;
    els.disconnectBtn.disabled = !enabled;
  }

  function showWelcome() {
    els.welcomeView.classList.remove("hidden");
    els.lobbyView.classList.add("hidden");
    els.gameView.classList.add("hidden");
  }

  function showLobbyScreen() {
    els.welcomeView.classList.add("hidden");
    els.lobbyView.classList.remove("hidden");
    els.gameView.classList.add("hidden");
    currentRoomId = null;
    clearInterval(timerHandle);
    refreshRooms();
  }

  function showGameScreen() {
    els.welcomeView.classList.add("hidden");
    els.lobbyView.classList.add("hidden");
    els.gameView.classList.remove("hidden");
  }

  const FACES = [
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#ffb067"/><path d="M12 30 20 8l12 18z" fill="#ff8f2a"/><path d="M52 30 44 8 32 26z" fill="#ff8f2a"/><path d="M16 28 23 14l8 12z" fill="#ffe7cf"/><path d="M48 28 41 14 33 26z" fill="#ffe7cf"/><ellipse cx="32" cy="40" rx="12" ry="9" fill="#fff8f1"/><circle cx="25" cy="33" r="2.5" fill="#3a2a22"/><circle cx="39" cy="33" r="2.5" fill="#3a2a22"/><path d="M32 37 29 41.5h6z" fill="#e15a3a"/></svg>`,
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#f6c7a1"/><path d="M14 30 18 12l14 14z" fill="#f3b183"/><path d="M50 30 46 12 32 26z" fill="#f3b183"/><path d="M16 28 20 16l8 10z" fill="#f7a8c4"/><path d="M48 28 44 16 36 26z" fill="#f7a8c4"/><circle cx="24" cy="34" r="2.4" fill="#3a2a22"/><circle cx="40" cy="34" r="2.4" fill="#3a2a22"/><path d="M32 38.5 29.6 42h4.8z" fill="#e989a8"/><path d="M14 38h8M42 38h8M16 42h7M41 42h7" stroke="#c9846a" stroke-width="1.4" stroke-linecap="round"/></svg>`,
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#f7f4ef"/><circle cx="16" cy="16" r="10" fill="#2c2c2c"/><circle cx="48" cy="16" r="10" fill="#2c2c2c"/><ellipse cx="22" cy="34" rx="8" ry="9" fill="#2c2c2c"/><ellipse cx="42" cy="34" rx="8" ry="9" fill="#2c2c2c"/><circle cx="24" cy="34" r="2.3" fill="#fff"/><circle cx="44" cy="34" r="2.3" fill="#fff"/><ellipse cx="32" cy="44" rx="4" ry="3" fill="#2c2c2c"/></svg>`,
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#cbb6ee"/><circle cx="22" cy="32" r="10" fill="#fff"/><circle cx="42" cy="32" r="10" fill="#fff"/><circle cx="22" cy="33" r="4.2" fill="#3a3158"/><circle cx="42" cy="33" r="4.2" fill="#3a3158"/><circle cx="23.4" cy="31.6" r="1.4" fill="#fff"/><circle cx="43.4" cy="31.6" r="1.4" fill="#fff"/><path d="M32 40 28.5 45h7z" fill="#f0a35e"/></svg>`,
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="36" r="24" fill="#ffe9f1"/><ellipse cx="18" cy="18" rx="7" ry="16" fill="#ffd3e4"/><ellipse cx="46" cy="18" rx="7" ry="16" fill="#ffd3e4"/><ellipse cx="18" cy="18" rx="3.2" ry="10" fill="#ffb4cf"/><ellipse cx="46" cy="18" rx="3.2" ry="10" fill="#ffb4cf"/><circle cx="25" cy="38" r="2.3" fill="#5a3b4a"/><circle cx="39" cy="38" r="2.3" fill="#5a3b4a"/><ellipse cx="32" cy="44" rx="3" ry="2.2" fill="#f28ab4"/></svg>`,
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="34" r="24" fill="#c68642"/><circle cx="14" cy="16" r="9" fill="#c68642"/><circle cx="50" cy="16" r="9" fill="#c68642"/><circle cx="14" cy="16" r="4.5" fill="#e7c08a"/><circle cx="50" cy="16" r="4.5" fill="#e7c08a"/><ellipse cx="32" cy="42" rx="10" ry="8" fill="#f3ddb8"/><circle cx="25" cy="34" r="2.4" fill="#3a2a22"/><circle cx="39" cy="34" r="2.4" fill="#3a2a22"/><ellipse cx="32" cy="40" rx="3.2" ry="2.4" fill="#8d5a32"/></svg>`,
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="36" r="24" fill="#7dce82"/><circle cx="20" cy="22" r="9" fill="#fff"/><circle cx="44" cy="22" r="9" fill="#fff"/><circle cx="20" cy="22" r="4" fill="#245c32"/><circle cx="44" cy="22" r="4" fill="#245c32"/><path d="M22 42c3 5 17 5 20 0" fill="none" stroke="#245c32" stroke-width="2.4" stroke-linecap="round"/><circle cx="18" cy="40" r="3" fill="#f7b4c8" opacity=".8"/><circle cx="46" cy="40" r="3" fill="#f7b4c8" opacity=".8"/></svg>`,
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#31455c"/><ellipse cx="32" cy="42" rx="14" ry="12" fill="#f7f4ef"/><circle cx="24" cy="30" r="2.4" fill="#f7f4ef"/><circle cx="40" cy="30" r="2.4" fill="#f7f4ef"/><path d="M32 34 27 39h10z" fill="#f0a35e"/></svg>`,
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="34" r="22" fill="#e8b86d"/><ellipse cx="12" cy="36" rx="10" ry="14" fill="#d39a45"/><ellipse cx="52" cy="36" rx="10" ry="14" fill="#d39a45"/><circle cx="25" cy="32" r="2.4" fill="#3a2a22"/><circle cx="39" cy="32" r="2.4" fill="#3a2a22"/><ellipse cx="32" cy="40" rx="5" ry="4" fill="#f6e2c4"/><ellipse cx="32" cy="46" rx="4" ry="3" fill="#e15a3a"/></svg>`,
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#f2c14e"/><circle cx="32" cy="36" r="16" fill="#ffe7a3"/><circle cx="26" cy="34" r="2.3" fill="#3a2a22"/><circle cx="38" cy="34" r="2.3" fill="#3a2a22"/><path d="M32 38 29.5 41.5h5z" fill="#e07a4a"/><path d="M18 22c4 4 6 4 8-1M46 22c-4 4-6 4-8-1" fill="none" stroke="#c9842a" stroke-width="2" stroke-linecap="round"/></svg>`,
  ];

  function faceIndex(name) {
    const key = (name || "?").trim().toLowerCase();
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    return hash % FACES.length;
  }

  function avatar(name) {
    const span = document.createElement("span");
    span.className = "avatar";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = FACES[faceIndex(name)];
    return span;
  }

  function celebrate() {
    const colors = ["#b7d6f5", "#ffc857", "#d6e8f8", "#5ec8ff", "#ff6b7a"];
    for (let i = 0; i < 28; i++) {
      const bit = document.createElement("span");
      bit.className = "confetti";
      bit.style.left = Math.random() * 100 + "vw";
      bit.style.background = colors[i % colors.length];
      bit.style.animationDelay = (Math.random() * 0.25) + "s";
      els.fxHost.appendChild(bit);
      setTimeout(() => bit.remove(), 1200);
    }
  }

  function logProtocol(direction, msg) {
    if (!els.protocolLog) return;
    const line = `${new Date().toLocaleTimeString()} ${direction} ${msg.type}` +
      (msg.roomId ? ` room=${msg.roomId}` : "");
    protocolLines.unshift(line);
    while (protocolLines.length > 40) protocolLines.pop();
    els.protocolLog.textContent = protocolLines.join("\n");
  }

  function send(msg) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      toast("Connect first", true);
      return false;
    }
    logProtocol("→", msg);
    ws.send(JSON.stringify(msg));
    return true;
  }

  function isPlayerConnected() {
    return !!(ws && ws.readyState === WebSocket.OPEN && playerId);
  }

  async function loadServerInfo() {
    try {
      const res = await fetch("/api/server-info");
      serverInfo = await res.json();
      wsUrl = serverInfo.wsUrl || wsUrl;
      if (els.serverInfo) {
        els.serverInfo.textContent = `${serverInfo.serverName} ready`;
      }
      if (els.heroStatus) els.heroStatus.textContent = "Server online";
      if (els.heroMeta) {
        els.heroMeta.textContent = `${serverInfo.players} players · ${serverInfo.rooms} rooms`;
      }
      // Header pill = player session, not HTTP. Show Ready until Play now connects.
      if (!isPlayerConnected()) {
        setStatus("Ready", "ok");
      }
      renderServiceMap();
    } catch (_) {
      if (els.heroStatus) els.heroStatus.textContent = "Server offline";
      if (!isPlayerConnected()) {
        setStatus("Server offline", "offline");
      }
    }
  }

  function renderServiceMap() {
    if (!serverInfo || !els.serviceMap) return;
    const rows = [
      ["Web UI", `http://${location.host}/`],
      ["WebSocket", serverInfo.wsUrl],
      ["TCP NIO", `${serverInfo.host}:${serverInfo.tcpPort}`],
      ["UDP beacon", `${serverInfo.multicastGroup}:${serverInfo.multicastPort}`],
    ];
    els.serviceMap.innerHTML = "";
    rows.forEach(([title, addr]) => {
      const li = document.createElement("li");
      li.innerHTML = `<strong>${title}</strong><br/><span class="muted">${addr}</span>`;
      els.serviceMap.appendChild(li);
    });
  }

  async function loadLab() {
    if (!els.conceptGrid) return;
    try {
      const res = await fetch("/api/network-lab");
      const data = await res.json();
      els.conceptGrid.innerHTML = "";
      (data.concepts || []).forEach((c) => {
        const card = document.createElement("article");
        card.className = "concept";
        card.innerHTML = `<div class="lecture">${c.lecture}</div><h3>${c.name}</h3><p>${c.meaning}</p><p>${c.evidence}</p>`;
        els.conceptGrid.appendChild(card);
      });
    } catch (_) {
      els.conceptGrid.innerHTML = `<p class="muted">Lab unavailable</p>`;
    }
  }

  function emptyNote(text) {
    const p = document.createElement("p");
    p.className = "empty-note";
    p.textContent = text;
    return p;
  }

  function renderBoard(board) {
    els.statsBox.replaceChildren();
    if (!board.length) {
      els.statsBox.appendChild(emptyNote("Play a match to fill the board."));
      return;
    }
    const top = Math.max(...board.map((p) => Number(p.totalScore) || 0), 1);
    board.forEach((p, i) => {
      const row = document.createElement("article");
      row.className = "rank-row" + (i === 0 ? " is-first" : "");
      const place = document.createElement("span");
      place.className = "rank-place";
      place.textContent = String(i + 1);
      const who = document.createElement("div");
      who.className = "rank-who";
      who.appendChild(avatar(p.playerName));
      const name = document.createElement("div");
      const strong = document.createElement("strong");
      strong.textContent = p.playerName || "Player";
      const meta = document.createElement("span");
      const played = Number(p.matchesPlayed) || 0;
      const wins = Number(p.wins) || 0;
      meta.textContent = `${played} ${played === 1 ? "match" : "matches"} · ${wins} ${wins === 1 ? "win" : "wins"}`;
      name.append(strong, meta);
      who.appendChild(name);
      const score = document.createElement("div");
      score.className = "rank-score";
      const pts = document.createElement("strong");
      pts.textContent = String(p.totalScore ?? 0);
      const label = document.createElement("span");
      label.textContent = "pts";
      score.append(pts, label);
      const bar = document.createElement("div");
      bar.className = "rank-bar";
      const fill = document.createElement("span");
      fill.style.width = `${Math.max(8, Math.round(((Number(p.totalScore) || 0) / top) * 100))}%`;
      bar.appendChild(fill);
      row.append(place, who, score, bar);
      els.statsBox.appendChild(row);
    });
  }

  function renderHistory(matches) {
    els.historyBox.replaceChildren();
    if (!matches.length) {
      els.historyBox.appendChild(emptyNote("No matches yet."));
      return;
    }
    matches.slice(0, 8).forEach((m) => {
      const card = document.createElement("article");
      card.className = "match-card";
      const head = document.createElement("div");
      head.className = "match-head";
      const title = document.createElement("strong");
      title.textContent = m.roomName || "Trivia Room";
      const when = document.createElement("span");
      when.textContent = m.endedAt ? new Date(m.endedAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
      head.append(title, when);
      const scores = document.createElement("ol");
      scores.className = "match-scores";
      const sorted = [...(m.scores || [])].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
      sorted.forEach((s, i) => {
        const li = document.createElement("li");
        if (i === 0) li.className = "winner";
        const n = document.createElement("span");
        n.textContent = s.playerName || "Player";
        const sc = document.createElement("strong");
        sc.textContent = String(s.score ?? 0);
        li.append(n, sc);
        scores.appendChild(li);
      });
      card.append(head, scores);
      els.historyBox.appendChild(card);
    });
  }

  async function loadStats() {
    try {
      const [boardRes, matchRes] = await Promise.all([fetch("/api/leaderboard"), fetch("/api/matches")]);
      const board = await boardRes.json();
      const matches = await matchRes.json();
      renderBoard(Array.isArray(board) ? board : []);
      renderHistory(Array.isArray(matches) ? matches : []);
    } catch (err) {
      els.statsBox.replaceChildren(emptyNote(err.message || "Scores unavailable"));
    }
  }

  async function loadPlayers() {
    try {
      const res = await fetch("/api/players");
      const players = (await res.json()).filter((p) => p.connected !== false);
      els.playerList.innerHTML = "";
      if (!players.length) {
        const li = document.createElement("li");
        li.textContent = "No one else is here yet.";
        els.playerList.appendChild(li);
        return;
      }
      players.forEach((p) => {
        const li = document.createElement("li");
        li.appendChild(avatar(p.playerName));
        const text = document.createElement("span");
        text.textContent = p.roomId ? `${p.playerName} · in a room` : `${p.playerName} · lobby`;
        li.appendChild(text);
        els.playerList.appendChild(li);
      });
    } catch (_) {}
  }

  function refreshRooms() {
    if (ws && ws.readyState === WebSocket.OPEN && !currentRoomId) {
      send({ type: "LIST_ROOMS" });
    } else {
      loadRoomsHttp();
    }
  }

  async function loadRoomsHttp() {
    try {
      const res = await fetch("/api/rooms");
      const rooms = await res.json();
      if (!currentRoomId) renderRooms(rooms, !!(ws && ws.readyState === WebSocket.OPEN));
    } catch (_) {}
  }

  function connect(opts = {}) {
    const resume = !opts.fresh && !!sessionToken;
    const name = els.playerName.value.trim() || playerName || "Player";
    playerName = name;
    intentionalClose = false;
    setStatus(resume ? "Reconnecting…" : "Connecting…", "subtle");
    setStep(2);
    ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      setStatus("Online", "ok");
      els.connectBtn.disabled = true;
      setLobbyActions(true);
      els.rttPill.classList.remove("hidden");
      if (resume) {
        send({ type: "RESUME", sessionToken, clientId: crypto.randomUUID() });
      } else {
        send({ type: "HELLO", playerName: name, clientId: crypto.randomUUID() });
      }
      startPingLoop();
      startRoomRefresh();
      if (!resume) {
        showLobbyScreen();
        toast(`Welcome, ${name}!`);
      }
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        logProtocol("←", msg);
        onMessage(msg);
      } catch (err) {
        console.error(err);
      }
    };
    ws.onclose = () => {
      stopPingLoop();
      stopRoomRefresh();
      els.connectBtn.disabled = false;
      setLobbyActions(false);
      els.rttPill.classList.add("hidden");
      playerId = null;
      if (!intentionalClose && sessionToken && resumeAttempts < 3) {
        setStatus("Reconnecting…", "subtle");
        resumeAttempts += 1;
        toast("Connection lost — trying to resume…");
        setTimeout(() => connect({ resume: true }), 800 * resumeAttempts);
        return;
      }
      if (intentionalClose) {
        sessionToken = null;
        sessionStorage.removeItem("triviaSessionToken");
        currentRoomId = null;
        showWelcome();
        setStep(1);
        loadServerInfo(); // back to Ready / Server offline
      } else {
        setStatus("Disconnected", "offline");
        loadServerInfo();
      }
    };
    ws.onerror = () => {
      if (!sessionToken) toast("Could not connect. Is the server running?", true);
    };
  }

  function disconnect() {
    intentionalClose = true;
    resumeAttempts = 0;
    if (ws && ws.readyState === WebSocket.OPEN) {
      send({ type: "GOODBYE" });
      ws.close();
    } else if (ws) {
      ws.close();
    }
  }

  function startPingLoop() {
    stopPingLoop();
    const beat = () => send({ type: "PING", serverTime: Date.now() });
    beat();
    pingHandle = setInterval(beat, Math.max(500, heartbeatIntervalMs));
  }
  function stopPingLoop() {
    if (pingHandle) clearInterval(pingHandle);
    pingHandle = null;
  }
  function startRoomRefresh() {
    stopRoomRefresh();
    roomRefreshHandle = setInterval(() => {
      if (!currentRoomId) refreshRooms();
      loadPlayers();
    }, 3000);
  }
  function stopRoomRefresh() {
    if (roomRefreshHandle) clearInterval(roomRefreshHandle);
    roomRefreshHandle = null;
  }

  function onMessage(msg) {
    switch (msg.type) {
      case "WELCOME":
        playerId = msg.playerId;
        playerName = msg.playerName || playerName;
        sessionToken = msg.sessionToken || (msg.extra && msg.extra.sessionToken) || sessionToken;
        if (sessionToken) sessionStorage.setItem("triviaSessionToken", sessionToken);
        if (msg.extra && msg.extra.heartbeatIntervalMs) {
          heartbeatIntervalMs = Number(msg.extra.heartbeatIntervalMs) || heartbeatIntervalMs;
          startPingLoop();
        }
        resumeAttempts = 0;
        setStatus(playerName, "ok");
        if (msg.roomId) {
          currentRoomId = msg.roomId;
          setStep(4);
        } else {
          setStep(3);
          showLobbyScreen();
        }
        if (msg.extra && msg.extra.resumed) toast("Session restored");
        loadPlayers();
        refreshRooms();
        break;
      case "ERROR": {
        const err = String(msg.error || "");
        const lower = err.toLowerCase();
        if (lower.includes("still active") && resumeAttempts < 3) {
          resumeAttempts += 1;
          intentionalClose = true;
          if (ws) ws.close();
          setTimeout(() => {
            intentionalClose = false;
            connect();
          }, 400);
          break;
        }
        if (lower.includes("token") || lower.includes("not recoverable") || lower.includes("recovery window")) {
          sessionToken = null;
          sessionStorage.removeItem("triviaSessionToken");
          intentionalClose = true;
          if (ws) ws.close();
          setTimeout(() => {
            intentionalClose = false;
            connect({ fresh: true });
          }, 200);
          break;
        }
        toast(err || "Something went wrong", true);
        break;
      }
      case "PONG": {
        const sent = msg.extra && msg.extra.clientTime ? Number(msg.extra.clientTime) : null;
        if (sent) {
          els.rttPill.textContent = `${Math.max(0, Date.now() - sent)} ms`;
        }
        break;
      }
      case "ROOM_LIST":
        if (!currentRoomId) renderRooms(msg.rooms || [], true);
        break;
      case "ROOM_CREATED":
        currentRoomId = msg.roomId;
        els.chatLog.innerHTML = "";
        toast("Room ready — share the code");
        break;
      case "ROOM_STATE":
        currentRoomId = msg.roomId;
        showGame(msg);
        setStep(4);
        break;
      case "QUESTION":
        hideResults();
        showQuestion(msg);
        break;
      case "ANSWER_RESULT":
        handleAnswerResult(msg);
        break;
      case "SCORE_UPDATE":
        renderScores(msg.scores || []);
        break;
      case "GAME_OVER":
        showRoundResults(msg.scores || []);
        break;
      case "CHAT":
        appendChat(msg.from, msg.text, msg.from === "System");
        break;
      case "PLAYER_LEFT":
        appendChat("System", `${msg.from || "Someone"} left`, true);
        break;
      default:
        break;
    }
  }

  function handleAnswerResult(msg) {
    els.answerFeedback.textContent = msg.correct ? `Nice! +${msg.points}` : "Not quite";
    els.answerFeedback.className = "feedback " + (msg.correct ? "ok" : "bad");
    [...els.options.children].forEach((btn, i) => {
      if (msg.correct && selectedOption === i) btn.classList.add("correct");
      if (!msg.correct && selectedOption === i) btn.classList.add("wrong");
    });
    if (msg.correct) celebrate();
    renderScores(msg.scores || []);
  }

  function appendChat(from, text, system = false) {
    const mine = !system && from && playerName && from === playerName;
    const line = document.createElement("div");
    line.className = "chat-line " + (system ? "system" : mine ? "mine" : "theirs");
    if (!system) line.appendChild(avatar(from));
    const bubble = document.createElement("div");
    bubble.className = "chat-bubble";
    if (!system) {
      const who = document.createElement("span");
      who.className = "who";
      who.textContent = from || "Unknown";
      bubble.appendChild(who);
    }
    const body = document.createElement("div");
    body.textContent = system ? `${from}: ${text || ""}` : (text || "");
    bubble.appendChild(body);
    line.appendChild(bubble);
    els.chatLog.appendChild(line);
    els.chatLog.scrollTop = els.chatLog.scrollHeight;
  }

  function renderRooms(rooms, canJoin) {
    els.roomList.innerHTML = "";
    if (!rooms.length) {
      const li = document.createElement("li");
      li.className = "room-card";
      li.textContent = "No live rooms yet. Create one!";
      els.roomList.appendChild(li);
      return;
    }
    rooms.forEach((room) => {
      const li = document.createElement("li");
      li.className = "room-card";
      const title = document.createElement("strong");
      title.textContent = room.roomName || "Room";
      const meta = document.createElement("div");
      meta.className = "meta";
      const names = (room.playerNames || []).join(", ") || "waiting for players";
      meta.textContent = `${room.players}/${room.maxPlayers} · ${names}`;
      li.appendChild(title);
      li.appendChild(meta);
      if (canJoin) {
        const joinable = room.joinable !== false && room.status === "WAITING";
        const btn = document.createElement("button");
        btn.className = joinable ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm";
        btn.textContent = joinable ? "Join" : "In progress";
        btn.disabled = !joinable;
        btn.onclick = () => {
          els.joinCode.value = room.roomId;
          send({ type: "JOIN_ROOM", roomId: room.roomId });
        };
        li.appendChild(btn);
      }
      els.roomList.appendChild(li);
    });
  }

  function setGameActionButton(mode) {
    // waiting | playing | finished
    els.startBtn.classList.remove("btn-primary", "btn-ongoing", "is-ongoing");
    if (mode === "playing") {
      els.startBtn.textContent = "Game on";
      els.startBtn.disabled = true;
      els.startBtn.classList.add("btn-ongoing", "is-ongoing");
      els.startBtn.setAttribute("aria-live", "polite");
      return;
    }
    if (mode === "finished") {
      els.startBtn.textContent = "Play again";
      els.startBtn.disabled = false;
      els.startBtn.classList.add("btn-primary");
      return;
    }
    els.startBtn.textContent = "Start";
    els.startBtn.disabled = false;
    els.startBtn.classList.add("btn-primary");
  }

  function showGame(state) {
    showGameScreen();
    els.roomTitle.textContent = state.roomName || "Room";
    els.roomCodeLabel.textContent = state.roomId || currentRoomId || "—";
    const count = (state.players || []).length;
    const playing = state.status === "PLAYING";
    els.roomStatus.textContent =
      state.status === "WAITING"
        ? `Waiting · ${count} player${count === 1 ? "" : "s"}`
        : `Game on · ${count} player${count === 1 ? "" : "s"}`;
    setGameActionButton(playing ? "playing" : state.status === "FINISHED" ? "finished" : "waiting");
    els.playerChips.innerHTML = "";
    (state.players || []).forEach((name) => {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.appendChild(avatar(name));
      chip.appendChild(document.createTextNode(name));
      els.playerChips.appendChild(chip);
    });
  }

  function lockOptions() {
    [...els.options.children].forEach((btn) => {
      btn.disabled = true;
    });
  }

  function submitAnswer(optionIndex) {
    if (selectedOption != null || optionIndex == null) return;
    selectedOption = optionIndex;
    const chosen = els.options.children[optionIndex];
    if (chosen) chosen.classList.add("selected");
    lockOptions();
    els.answerFeedback.textContent = "Answer locked";
    els.answerFeedback.className = "feedback";
    send({ type: "ANSWER", roomId: currentRoomId, qIndex: currentQIndex, optionIndex });
  }

  function showQuestion(msg) {
    currentQIndex = msg.qIndex;
    selectedOption = null;
    endsAt = msg.endsAt;
    questionStartedAt = Date.now();
    questionDuration = Math.max(1000, (endsAt || Date.now()) - questionStartedAt);
    els.questionMeta.textContent = `Question ${msg.qIndex + 1}`;
    els.questionText.textContent = msg.text;
    els.questionText.classList.remove("animate-in");
    void els.questionText.offsetWidth;
    els.questionText.classList.add("animate-in");
    els.answerFeedback.textContent = "Tap an answer to lock it in";
    els.answerFeedback.className = "feedback";
    setGameActionButton("playing");
    els.options.innerHTML = "";
    (msg.options || []).forEach((opt, i) => {
      const btn = document.createElement("button");
      btn.className = "option";
      const letter = document.createElement("span");
      letter.className = "opt-letter";
      letter.textContent = String.fromCharCode(65 + i);
      const label = document.createElement("span");
      label.className = "opt-label";
      label.textContent = opt;
      btn.append(letter, label);
      btn.style.animationDelay = `${i * 0.05}s`;
      btn.classList.add("animate-in");
      btn.onclick = () => submitAnswer(i);
      els.options.appendChild(btn);
    });
    clearInterval(timerHandle);
    timerHandle = setInterval(updateTimer, 100);
    updateTimer();
  }

  function updateTimer() {
    if (!endsAt) {
      els.timerText.textContent = "—";
      els.timerBar.style.width = "100%";
      els.timerArc.style.strokeDashoffset = "0";
      return;
    }
    const remaining = Math.max(0, endsAt - Date.now());
    const secs = (remaining / 1000).toFixed(0);
    els.timerText.textContent = secs;
    const pct = Math.max(0, Math.min(1, remaining / questionDuration));
    els.timerBar.style.width = pct * 100 + "%";
    els.timerArc.style.strokeDashoffset = String((1 - pct) * RING);
    const urgent = remaining <= 5000;
    els.timer.classList.toggle("urgent", urgent);
    els.timerBar.classList.toggle("urgent", urgent);
    if (remaining === 0) lockOptions();
  }

  function rankedScores(scores) {
    return [...(scores || [])].sort((a, b) => (b.score || 0) - (a.score || 0));
  }

  function renderScores(scores) {
    const ranked = rankedScores(scores);
    els.scoreList.innerHTML = "";
    ranked.forEach((s, idx) => {
      const li = document.createElement("li");
      if (idx === 0) li.classList.add("leader");
      const place = document.createElement("span");
      place.className = "live-place";
      place.textContent = String(idx + 1);
      const name = document.createElement("span");
      name.className = "live-name";
      name.textContent = s.playerName || "Player";
      const pts = document.createElement("strong");
      pts.className = "live-pts";
      pts.textContent = String(s.score ?? 0);
      li.append(place, avatar(s.playerName), name, pts);
      els.scoreList.appendChild(li);
    });
  }

  function hideResults() {
    if (els.resultsOverlay) els.resultsOverlay.classList.add("hidden");
  }

  function showRoundResults(scores) {
    const ranked = rankedScores(scores);
    renderScores(ranked);
    lockOptions();
    setGameActionButton("finished");
    els.questionMeta.textContent = "Round complete";
    els.questionText.textContent = "Final standings";
    els.options.innerHTML = "";
    els.answerFeedback.textContent = "";
    els.answerFeedback.className = "feedback";
    els.timerText.textContent = "✓";

    const top = ranked[0];
    const topScore = top ? Number(top.score) || 0 : 0;
    const winners = ranked.filter((s) => (Number(s.score) || 0) === topScore);
    if (!top) {
      els.resultsTitle.textContent = "No scores";
      els.resultsSubtitle.textContent = "Play another round when you’re ready.";
    } else if (winners.length > 1) {
      els.resultsTitle.textContent = "It's a tie!";
      els.resultsSubtitle.textContent = winners.map((w) => w.playerName).join(" & ")
        + ` · ${topScore} pts`;
    } else {
      const youWon = playerName && top.playerName === playerName;
      els.resultsTitle.textContent = youWon ? "You win!" : `${top.playerName} wins!`;
      els.resultsSubtitle.textContent = `${topScore} points`;
    }

    els.resultsBoard.innerHTML = "";
    ranked.forEach((s, idx) => {
      const li = document.createElement("li");
      if (idx === 0 || (winners && winners.some((w) => w.playerName === s.playerName) && (Number(s.score) || 0) === topScore)) {
        li.classList.add("winner");
      }
      const rank = document.createElement("span");
      rank.className = "results-rank";
      rank.textContent = idx === 0 ? "★" : String(idx + 1);
      const name = document.createElement("span");
      name.className = "results-name";
      name.textContent = s.playerName || "Player";
      const pts = document.createElement("span");
      pts.className = "results-score";
      pts.textContent = `${s.score ?? 0}`;
      li.appendChild(rank);
      li.appendChild(avatar(s.playerName));
      li.appendChild(name);
      li.appendChild(pts);
      els.resultsBoard.appendChild(li);
    });

    els.resultsOverlay.classList.remove("hidden");
    celebrate();
    loadStats();
    toast(top ? `${els.resultsTitle.textContent}` : "Round over");
  }

  function joinByCode() {
    const code = (els.joinCode.value || "").trim();
    if (!code) {
      toast("Enter a room code", true);
      return;
    }
    send({ type: "JOIN_ROOM", roomId: code });
  }

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      $("tab-" + tab.dataset.tab).classList.add("active");
      if (tab.dataset.tab === "stats") loadStats();
    });
  });

  els.connectBtn.onclick = connect;
  els.disconnectBtn.onclick = disconnect;
  els.createRoomBtn.onclick = () =>
    send({ type: "CREATE_ROOM", roomName: els.roomName.value.trim() || "Trivia Room", maxPlayers: 4 });
  els.joinCodeBtn.onclick = joinByCode;
  els.joinCode.addEventListener("keydown", (e) => { if (e.key === "Enter") joinByCode(); });
  els.refreshRoomsBtn.onclick = refreshRooms;
  els.refreshPlayersBtn.onclick = loadPlayers;
  els.statsBtn.onclick = loadStats;
  els.startBtn.onclick = () => {
    hideResults();
    send({ type: "START_GAME", roomId: currentRoomId });
  };
  els.resultsPlayAgainBtn.onclick = () => {
    hideResults();
    send({ type: "START_GAME", roomId: currentRoomId });
  };
  els.resultsCloseBtn.onclick = () => hideResults();
  els.leaveBtn.onclick = () => {
    hideResults();
    send({ type: "LEAVE_ROOM" });
    els.chatLog.innerHTML = "";
    showLobbyScreen();
    setStep(3);
  };
  els.copyInviteBtn.onclick = async () => {
    if (!currentRoomId) return;
    try {
      await navigator.clipboard.writeText(currentRoomId);
      toast("Code copied");
    } catch (_) {
      toast(currentRoomId);
    }
  };
  els.chatSendBtn.onclick = () => {
    const text = els.chatInput.value.trim();
    if (!text) return;
    if (!currentRoomId) {
      toast("Join a room to chat", true);
      return;
    }
    if (send({ type: "CHAT", text })) els.chatInput.value = "";
  };
  els.chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") els.chatSendBtn.click();
  });
  els.playerName.addEventListener("keydown", (e) => {
    if (e.key === "Enter") els.connectBtn.click();
  });

  window.addEventListener("pagehide", () => {
    if (currentRoomId || !ws || ws.readyState !== WebSocket.OPEN) return;
    intentionalClose = true;
    try { ws.send(JSON.stringify({ type: "GOODBYE" })); } catch (_) {}
    ws.close();
  });

  setLobbyActions(false);
  showWelcome();
  loadServerInfo();
  loadStats();
  loadPlayers();
  loadRoomsHttp();
  setInterval(() => {
    loadServerInfo();
    loadPlayers();
  }, 8000);
})();
