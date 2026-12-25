import { useCallback, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import {
  ACTOR_NAME,
  CLIENT_EVENTS,
  HOST_EVENTS,
  MOVE_THROTTLE_MS,
  createEnvelope,
  isValidRoomId,
} from "@/lib/multiplayer/protocol";
import { isForwardableClientEvent, isFrameSameDocument, readFrameMessage } from "@/lib/multiplayer/bridgeGate";
import { note } from "@/lib/worldDiagnostics";

const CONN_STORAGE_KEY = "arcanecircle_mp_conn_id";
const CONNECT_TIMEOUT_MS = 8000;

function getTabConnId() {
  let id = sessionStorage.getItem(CONN_STORAGE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(CONN_STORAGE_KEY, id);
  }
  return id;
}

export function useMultiplayerBridge({ iframeRef, roomId }) {
  const [status, setStatus] = useState(roomId ? "connecting" : "idle");
  const [session, setSession] = useState(null);
  const [notice, setNotice] = useState(null);
  const [frameReady, setFrameReady] = useState(false);

  const roomRef = useRef(null);
  const bridgeTokenRef = useRef(null);
  const lastMoveAtRef = useRef(0);
  const stageNotes = useRef({ hellos: 0, drops: 0 });

  const postToFrame = useCallback(
    (type, payload = {}) => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      // A frame that navigated away is no longer our document: stop sending and drop the
      // token, so the new page never receives it or any later room state.
      if (!isFrameSameDocument(win)) {
        bridgeTokenRef.current = null;
        return;
      }
      win.postMessage(createEnvelope(type, payload, bridgeTokenRef.current), "*");
    },
    [iframeRef]
  );

  // Listen to messages from the inline srcDoc game frame
  useEffect(() => {
    const onMessage = (event) => {
      const raw = event && event.data;
      const type = raw && typeof raw === "object" ? raw.type : "";
      const parsed = readFrameMessage(event, {
        frameWindow: iframeRef.current?.contentWindow,
        appOrigin: window.location.origin,
        expectedToken: bridgeTokenRef.current,
      });
      // Draft-preview diagnostics: which stage the frame handshake reached and why it
      // stopped. Records presence and outcomes only, never the token itself.
      if (type === CLIENT_EVENTS.HELLO && stageNotes.current.hellos < 4) {
        stageNotes.current.hellos += 1;
        note("frame", parsed ? "handshake accepted" : "handshake REJECTED");
        if (!parsed) {
          note("frame", `src=${event.source === iframeRef.current?.contentWindow ? "ok" : "MISMATCH"}`);
          note("frame", `origin=${event.origin || "none"} app=${window.location.origin}`);
        }
      }
      if (!parsed) {
        if (type && !bridgeTokenRef.current && stageNotes.current.drops < 3) {
          stageNotes.current.drops += 1;
          note("frame", `dropped before handshake: ${String(type).slice(0, 24)}`);
        }
        return;
      }

      if (parsed.type === CLIENT_EVENTS.HELLO) {
        if (!bridgeTokenRef.current) {
          bridgeTokenRef.current = crypto.randomUUID();
        }
        setFrameReady(true);
        postToFrame(HOST_EVENTS.WELCOME, {
          bridgeToken: bridgeTokenRef.current,
          mode: roomId ? "party" : "solo",
          roomId: roomId || null,
          status,
          seat: session?.seat ?? null,
          isHost: Boolean(session && session.seat === session.hostSeat),
          actorReady: Boolean(roomRef.current),
        });
        if (session) {
          postToFrame(HOST_EVENTS.SESSION, { roomId, ...session });
        }
        // The room can report before the frame has finished loading (a passcode
        // challenge, for instance), so replay the latest notice on every hello.
        if (notice) {
          postToFrame(HOST_EVENTS.NOTICE, notice);
        }
        return;
      }

      const room = roomRef.current;
      if (!room) return;

      if (parsed.type === CLIENT_EVENTS.MOVE) {
        const now = Date.now();
        if (now - lastMoveAtRef.current < MOVE_THROTTLE_MS) return;
        lastMoveAtRef.current = now;
        room.send({ type: "move", payload: parsed.payload });
        return;
      }

      if (!isForwardableClientEvent(parsed.type)) return;
      room.send({ type: parsed.type.replace(/^ac:/, ""), payload: parsed.payload });
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [iframeRef, postToFrame, roomId, session, status, notice]);

  // Connect to the private Actor room only when an invite roomId is present
  useEffect(() => {
    if (!roomId || !isValidRoomId(roomId)) {
      setStatus("idle");
      setSession(null);
      setNotice(null);
      roomRef.current = null;
      return;
    }

    const actorHandle = base44.actors?.[ACTOR_NAME];
    if (typeof actorHandle !== "function") {
      setStatus("unavailable");
      const msg = {
        code: "actor_not_deployed",
        message: "Multiplayer room backend is not deployed yet. Solo play remains active.",
      };
      setNotice(msg);
      postToFrame(HOST_EVENTS.NOTICE, msg);
      return;
    }

    setStatus("connecting");
    setNotice(null);

    const connId = getTabConnId();
    const room = actorHandle(roomId).connect({ id: connId });
    roomRef.current = room;

    // A room that never answers (backend not deployed, mint refused, offline) must not
    // leave the panel spinning on "connecting" forever. If the socket does connect later,
    // the session message still flips the status back to connected.
    let opened = false;
    const connectTimer = setTimeout(() => {
      if (opened) return;
      const msg = {
        code: "room_unreachable",
        message: "The party backend isn't responding. Solo play still works.",
      };
      setStatus("unavailable");
      setNotice(msg);
      postToFrame(HOST_EVENTS.NOTICE, msg);
    }, CONNECT_TIMEOUT_MS);

    const sub = room.subscribe((msg) => {
      if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;
      const payload = msg.payload && typeof msg.payload === "object" ? msg.payload : {};

      if (msg.type === "session") {
        opened = true;
        clearTimeout(connectTimer);
        setStatus("connected");
        setNotice(null);
        setSession(payload);
        postToFrame(HOST_EVENTS.SESSION, { roomId, ...payload });
        return;
      }
      if (msg.type === "player_joined") {
        setNotice((prev) => (prev && ["guest_waiting", "join_blocked"].includes(prev.code) ? null : prev));
        setSession((prev) =>
          prev
            ? {
                ...prev,
                playerCount: payload.playerCount ?? prev.playerCount,
                difficulty: payload.difficulty ?? prev.difficulty,
                players: [
                  ...prev.players.filter((p) => p.seat !== payload.player?.seat),
                  ...(payload.player ? [payload.player] : []),
                ].sort((a, b) => a.seat - b.seat),
              }
            : prev
        );
        postToFrame(HOST_EVENTS.PLAYER_JOINED, payload);
        return;
      }
      if (msg.type === "player_left") {
        setSession((prev) =>
          prev
            ? {
                ...prev,
                hostSeat: payload.hostSeat ?? prev.hostSeat,
                playerCount: payload.playerCount ?? prev.playerCount,
                difficulty: payload.difficulty ?? prev.difficulty,
                players: prev.players.filter((p) => p.seat !== payload.seat),
              }
            : prev
        );
        postToFrame(HOST_EVENTS.PLAYER_LEFT, payload);
        return;
      }
      if (msg.type === "players_snapshot") {
        postToFrame(HOST_EVENTS.PLAYERS_SNAPSHOT, payload);
        return;
      }
      if (msg.type === "cast") {
        postToFrame(HOST_EVENTS.CAST, payload);
        return;
      }
      if (msg.type === "encounter_state") {
        postToFrame(HOST_EVENTS.ENCOUNTER_STATE, payload);
        return;
      }
      if (msg.type === "emote") {
        postToFrame(HOST_EVENTS.EMOTE, payload);
        return;
      }
      if (msg.type === "notice") {
        setNotice(payload);
        // Join diagnostics are for the party panel only, not the game's own toasts.
        if (payload.code !== "guest_waiting" && payload.code !== "join_blocked") {
          postToFrame(HOST_EVENTS.NOTICE, payload);
        }
      }
    });

    // Re-read the room on focus and on a short timer: a phone that slept through a
    // join would otherwise keep showing its last snapshot forever.
    const sync = () => {
      if (document.visibilityState === "visible") room.send({ type: "sync" });
    };
    const syncTimer = setInterval(sync, 6000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);

    return () => {
      clearInterval(syncTimer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
      clearTimeout(connectTimer);
      sub.unsubscribe();
      room.close();
      roomRef.current = null;
    };
  }, [postToFrame, roomId]);

  // The frame greets once per load, so re-send the welcome whenever the room state it was
  // welcomed with changes: joining a party after the game loaded, leaving it, or connecting.
  useEffect(() => {
    if (!frameReady) return;
    postToFrame(HOST_EVENTS.WELCOME, {
      bridgeToken: bridgeTokenRef.current,
      mode: roomId ? "party" : "solo",
      roomId: roomId || null,
      status,
      seat: session?.seat ?? null,
      isHost: Boolean(session && session.seat === session.hostSeat),
      actorReady: Boolean(roomRef.current),
    });
    if (session) {
      postToFrame(HOST_EVENTS.SESSION, { roomId, ...session });
    }
  }, [frameReady, roomId, status, session, postToFrame]);

  const sendHostAction = useCallback((type, payload = {}) => {
    roomRef.current?.send({ type, payload });
  }, []);

  // Tell the game frame to adopt the account's saved wizard name, so its own save and HUD
  // match the profile instead of keeping the name another account already holds. The frame
  // accepts it only with the handshake token, and re-applies its own name rule.
  const sendWizardName = useCallback((name) => postToFrame(HOST_EVENTS.SET_NAME, { name }), [postToFrame]);

  return {
    status,
    session,
    notice,
    frameReady,
    // Shared with the staged world host: the frame proves itself with this token.
    bridgeTokenRef,
    isHost: Boolean(session && session.seat === session.hostSeat),
    sendHostAction,
    sendWizardName,
  };
}