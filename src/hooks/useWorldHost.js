import { useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { createWorldHost } from "@/drafts/world/bridge.mjs";
import { worldRoomId } from "@/drafts/world/config.mjs";
import { isFrameSameDocument } from "@/lib/multiplayer/bridgeGate";
import { note } from "@/lib/worldDiagnostics";

const CONN_KEY = "arcanecircle_world_conn_id";

function tabConnId() {
  let id = sessionStorage.getItem(CONN_KEY);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(CONN_KEY, id);
  }
  return id;
}

// Staged host for the shared world. It stays inert until the game frame sends a
// world:request, which the frame only does while <meta name="ac-world"> is
// /ac-world/v1. With the flag off no socket is opened, and the private-party
// channel is untouched: the two channels cannot validate each other's envelopes.
export function useWorldHost({ iframeRef, tokenRef, nameRef }) {
  const hostRef = useRef(null);
  const stageRef = useRef({ requests: 0 });

  useEffect(() => {
    const postToFrame = (envelope) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || !isFrameSameDocument(win)) {
        note("host", "reply not delivered: frame check");
        return;
      }
      win.postMessage(envelope, "*");
    };

    const connect = () => {
      const actor = base44.actors?.ArcaneWorldInstance;
      if (typeof actor !== "function") throw new Error("world actor is not deployed");
      return actor(worldRoomId()).connect({ id: tabConnId() });
    };

    const host = createWorldHost({
      connect,
      postToFrame,
      identityName: () => nameRef?.current || null,
      log: (stage, detail) => note(stage, detail),
    });
    hostRef.current = host;

    const onMessage = (event) => {
      // The frame is only trusted once the party bridge welcomed it with a token,
      // so a message that arrives before that cannot open a world connection.
      const token = tokenRef.current;
      const raw = event && event.data;
      const type = raw && typeof raw === "object" ? raw.type : "";
      // Draft-preview diagnostics: did the host see the frame's world request at all, and
      // did it carry the token the handshake issues? Presence only, never the token.
      if (type === "world:request" && stageRef.current.requests < 4) {
        stageRef.current.requests += 1;
        const op = raw.body && typeof raw.body === "object" ? raw.body.op : "?";
        note("host", `request ${String(op).slice(0, 12)} token=${token ? "yes" : "NO"}`);
      }
      if (!token) return;
      host.handleRequest(event, {
        frameWindow: iframeRef.current?.contentWindow,
        origin: window.location.origin,
        token,
      });
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      host.close();
      hostRef.current = null;
    };
  }, [iframeRef, tokenRef, nameRef]);

  return hostRef;
}