import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import AccountChip from "@/components/AccountChip";
import WorldDiagnostics from "@/components/WorldDiagnostics";
import PartyDrawer from "@/components/multiplayer/PartyDrawer";
import { useMultiplayerBridge } from "@/hooks/useMultiplayerBridge";
import { useWorldHost } from "@/hooks/useWorldHost";
import { useWorldProfile } from "@/hooks/useWorldProfile";
import { isValidRoomId } from "@/lib/multiplayer/protocol";
import { note } from "@/lib/worldDiagnostics";

export const Route = createFileRoute("/")({
  validateSearch: (search) => ({
    room: typeof search.room === "string" && isValidRoomId(search.room) ? search.room.trim() : undefined,
  }),
  head: () => ({
    meta: [{ title: "ArcaneCircle" }],
  }),
  component: GamePage,
});

function GamePage() {
  const { room: roomId } = Route.useSearch();
  const navigate = useNavigate();
  const iframeRef = useRef(null);
  const [gameHtml, setGameHtml] = useState("");
  const [loadError, setLoadError] = useState("");

  const { status, session, notice, isHost, sendHostAction, bridgeTokenRef, sendWizardName } = useMultiplayerBridge({
    iframeRef,
    roomId,
  });
  // A rename the player makes in the collision card is claimed by the account and then
  // adopted by the game frame, so the local save and the HUD stop holding the taken name.
  const { profile, conflict, rename } = useWorldProfile({ onRenamed: sendWizardName });
  // The account owns the wizard name, so the world pins it instead of trusting the save.
  const worldNameRef = useRef(null);
  useEffect(() => {
    worldNameRef.current = profile?.display_name || null;
  }, [profile]);
  useWorldHost({ iframeRef, tokenRef: bridgeTokenRef, nameRef: worldNameRef });

  useEffect(() => {
    const controller = new AbortController();

    fetch("/ArcaneCircle.html", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load game (${res.status})`);
        return res.text();
      })
      .then((html) => setGameHtml(html))
      .catch((err) => {
        if (err.name !== "AbortError") {
          setLoadError(err.message || "Unable to load ArcaneCircle.");
        }
      });

    const focusGame = () => {
      iframeRef.current?.contentWindow?.focus();
    };

    window.addEventListener("focus", focusGame);
    return () => {
      controller.abort();
      window.removeEventListener("focus", focusGame);
    };
  }, []);

  const handleSelectRoom = (nextRoomId) => {
    navigate({ to: "/", search: { room: nextRoomId } });
  };

  const handleLeaveRoom = () => {
    navigate({ to: "/", search: { room: undefined } });
  };

  const [frameState, setFrameState] = useState({ partyReady: false, onHome: false });
  useEffect(() => watchFrameState(iframeRef.current, setFrameState), [gameHtml, loadError]);

  // The game reports a frame that threw instead of dying silently: its loop keeps running,
  // and the reason is named here rather than guessed at from a stale canvas.
  useEffect(() => {
    const onFault = (event) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (data?.channel !== "arcanecircle-frame" || data?.type !== "fault") return;
      note("frame", "fault: " + String(data.message || "unknown"));
    };
    window.addEventListener("message", onFault);
    return () => window.removeEventListener("message", onFault);
  }, []);

  return (
    <main className="fixed inset-0 h-full w-full overflow-hidden bg-[#0a1025]">
      {loadError ? (
        <div className="flex h-full w-full items-center justify-center px-6 text-center text-sm text-[#fff0c9]">
          {loadError}
        </div>
      ) : gameHtml ? (
        <iframe
          ref={iframeRef}
          srcDoc={gameHtml}
          title="ArcaneCircle"
          allow="autoplay; fullscreen"
          onLoad={() => {
            note("frame", "game frame loaded");
            iframeRef.current?.contentWindow?.focus();
          }}
          className="block h-full w-full border-0 bg-[#0a1025]"
        />
      ) : null}

      {gameHtml && !loadError ? (
        <AccountChip profile={profile} conflict={conflict} onRename={rename} showPill={frameState.onHome} />
      ) : null}

      <div style={{ display: frameState.partyReady && gameHtml && !loadError ? 'contents' : 'none' }}>
      <PartyDrawer
        roomId={roomId}
        status={status}
        session={session}
        notice={notice}
        isHost={isHost}
        onSelectRoom={handleSelectRoom}
        onLeaveRoom={handleLeaveRoom}
        onHostAction={sendHostAction}
      />
      </div>

      <WorldDiagnostics visible={frameState.onHome} />
    </main>
  );
}

// Parent page only. The same-origin game owns the timing of fades and crossings.
// Reports the frame's party readiness and whether its menu is the visible screen,
// so the app's own chrome stays off the field's HUD. Keep the room bridge and
// drawer mounted. The return value is the effect cleanup.
function watchFrameState(frame, report) {
  const reset = () => report({ partyReady: false, onHome: false });
  reset();
  if (!frame) return;
  let observer, child;
  function detach() {
    observer?.disconnect();
    child?.removeEventListener('pagehide', hide);
    child?.removeEventListener('error', fault);
    observer = child = undefined;
  }
  function hide() {
    detach();
    reset();
  }
  // An error thrown outside the game's own loop (a handler, a promise) is reported too,
  // so a freeze never has to be diagnosed from a stale picture.
  function fault(event) {
    note('frame', 'error: ' + String(event?.message || 'unknown'));
  }
  function attach() {
    detach();
    const root = frame.contentDocument?.documentElement;
    if (!root) return reset();
    const home = root.querySelector('#home');
    const sync = () =>
      report({
        partyReady: root.dataset.acPartyReady === '1',
        onHome: !!home && !home.hidden,
      });
    observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-ac-party-ready'] });
    if (home) observer.observe(home, { attributes: true, attributeFilter: ['hidden'] });
    child = root.ownerDocument.defaultView;
    child?.addEventListener('pagehide', hide);
    child?.addEventListener('error', fault);
    sync();
  }
  frame.addEventListener('load', attach);
  attach();
  return () => {
    frame.removeEventListener('load', attach);
    detach();
  };
}