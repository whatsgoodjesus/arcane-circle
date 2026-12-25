import { useEffect, useState } from "react";
import { Check, Copy, Crown, KeyRound, Lock, LogOut, Shield, Unlock, UserX, Users, X } from "lucide-react";
import { createPrivateRoomId, extractRoomId } from "@/lib/multiplayer/protocol";

export default function PartyDrawer({ roomId, status, session, notice, isHost, onSelectRoom, onLeaveRoom, onHostAction }) {
  const [open, setOpen] = useState(false);
  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState("");
  const [copied, setCopied] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [passcodeOn, setPasscodeOn] = useState(false);
  // The room id comes from the URL, which the server render can lag behind (an invite
  // link opened or reloaded inside the preview). Render the room-free toggle on the server
  // and on the first client render, then switch to the real state after mount, so the
  // hydrated tree always matches.
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // The room never echoes the passcode back, so this only tracks what the host last sent.
  useEffect(() => {
    setPasscode("");
    setPasscodeOn(false);
  }, [roomId]);

  const inRoom = mounted ? roomId : undefined;
  const playerCount = session?.playerCount ?? (inRoom ? 1 : 0);

  const handleCreate = () => {
    setJoinError("");
    onSelectRoom(createPrivateRoomId());
  };

  const handleJoin = (e) => {
    e.preventDefault();
    const extracted = extractRoomId(joinInput);
    if (!extracted) {
      setJoinError("Enter the 5-digit party code.");
      return;
    }
    setJoinError("");
    setJoinInput("");
    onSelectRoom(extracted);
  };

  const handleCopyInvite = async () => {
    if (!roomId) return;
    const url = `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSetPasscode = (e) => {
    e.preventDefault();
    const value = passcode.trim().slice(0, 24);
    if (!value) return;
    onHostAction("host_config", { passcode: value });
    setPasscode("");
    setPasscodeOn(true);
  };

  const handleClearPasscode = () => {
    onHostAction("host_config", { passcode: "" });
    setPasscodeOn(false);
  };

  return (
    <div className="pointer-events-none fixed right-16 top-3 z-30 flex flex-col-reverse items-end gap-2 sm:right-40">
      {open && (
        <div className="pointer-events-auto w-72 rounded-xl border border-[#f3ce89]/30 bg-[#0b132b]/95 p-3.5 text-xs text-[#fff0c9] shadow-2xl backdrop-blur-md">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-medium text-[#f3ce89]">
              <Users className="h-3.5 w-3.5" />
              <span>Private Party</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close party panel"
              className="rounded p-1 text-[#fff0c9]/70 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {!roomId ? (
            <div className="space-y-2.5">
              <p className="text-[11px] leading-relaxed text-[#fff0c9]/75">
                Play solo as usual, or start a private party and share its 5-digit code.
              </p>
              <button
                type="button"
                onClick={handleCreate}
                className="w-full rounded-lg bg-[#f3ce89] px-3 py-2 font-medium text-[#172238] hover:brightness-105"
              >
                Create Private Invite
              </button>
              <form onSubmit={handleJoin} className="space-y-1.5 pt-1">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={5}
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value.replace(/\D/g, ""))}
                  placeholder="5-digit party code"
                  className="w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-center text-sm tracking-[0.3em] text-white placeholder:tracking-normal placeholder:text-xs placeholder:text-white/40 focus:border-[#86f6ff] focus:outline-none"
                />
                {joinError && <p className="text-[11px] text-[#ff9984]">{joinError}</p>}
                <button
                  type="submit"
                  className="w-full rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-[#fff0c9] hover:bg-white/10"
                >
                  Join Private Room
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-lg bg-black/30 px-2.5 py-1.5">
                <span className="text-[11px] text-[#fff0c9]/70">Status</span>
                <span className="font-medium capitalize text-[#86f6ff]">{status}</span>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-black/30 px-2.5 py-1.5">
                <span className="text-[11px] text-[#fff0c9]/70">Party code</span>
                <span className="font-mono text-sm tracking-[0.3em] text-[#f3ce89]">{roomId}</span>
              </div>

              {notice?.message && (
                <p className="rounded-lg border border-[#ff9984]/30 bg-[#ff9984]/10 px-2.5 py-1.5 text-[11px] text-[#ff9984]">
                  {notice.message}
                </p>
              )}

              <button
                type="button"
                onClick={handleCopyInvite}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#f3ce89] px-3 py-1.5 font-medium text-[#172238] hover:brightness-105"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? "Invite Link Copied" : "Copy Private Invite Link"}</span>
              </button>

              {session && (
                <div className="space-y-1.5 rounded-lg bg-black/25 p-2">
                  <div className="flex items-center justify-between text-[11px] text-[#fff0c9]/70">
                    <span>
                      Party ({session.playerCount}/{session.maxPlayers})
                    </span>
                    <span>Scaling {session.difficulty?.hpMultiplier ?? 1}x HP</span>
                  </div>
                  <div className="max-h-28 space-y-1 overflow-y-auto">
                    {session.players?.map((p) => (
                      <div key={p.seat} className="flex items-center justify-between rounded bg-white/5 px-2 py-1">
                        <span className="flex items-center gap-1 truncate">
                          {p.seat === session.hostSeat && <Crown className="h-3 w-3 text-[#f3ce89]" />}
                          <span className="truncate">{p.name}</span>
                          {p.seat === session.seat && <span className="text-[10px] text-[#86f6ff]">(You)</span>}
                        </span>
                        {isHost && p.seat !== session.seat && (
                          <button
                            type="button"
                            onClick={() => onHostAction("host_kick", { seat: p.seat })}
                            title="Remove from party"
                            className="rounded p-0.5 text-[#ff9984] hover:bg-white/10"
                          >
                            <UserX className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {isHost && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => onHostAction("host_config", { locked: !session?.locked })}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-white/20 bg-white/5 px-2.5 py-1.5 hover:bg-white/10"
                  >
                    {session?.locked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                    <span>{session?.locked ? "Unlock" : "Lock"}</span>
                  </button>

                  <form onSubmit={handleSetPasscode} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1 text-[#fff0c9]/70">
                        <KeyRound className="h-3 w-3" />
                        <span>Passcode</span>
                      </span>
                      <span className={passcodeOn ? "text-[#86f6ff]" : "text-[#fff0c9]/45"}>
                        {passcodeOn ? "Required" : "Not set"}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="Set a room passcode"
                        maxLength={24}
                        autoComplete="off"
                        aria-label="Room passcode"
                        className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs text-white placeholder:text-white/40 focus:border-[#86f6ff] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!passcode.trim()}
                        className="rounded-lg border border-white/20 bg-white/5 px-2.5 py-1.5 text-[#fff0c9] hover:bg-white/10 disabled:opacity-40"
                      >
                        Set
                      </button>
                    </div>
                    {passcodeOn && (
                      <button
                        type="button"
                        onClick={handleClearPasscode}
                        className="w-full rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-[#fff0c9]/80 hover:bg-white/10"
                      >
                        Clear passcode
                      </button>
                    )}
                  </form>
                </div>
              )}

              <button
                type="button"
                onClick={onLeaveRoom}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[#fff0c9]/80 hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Leave Party (Return to Solo)</span>
              </button>
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-[#f3ce89]/35 bg-[#0b132b]/85 px-3 py-1.5 text-xs font-medium text-[#fff0c9] shadow-lg backdrop-blur-md hover:border-[#f3ce89]/70"
      >
        {inRoom ? <Shield className="h-3.5 w-3.5 text-[#86f6ff]" /> : <Users className="h-3.5 w-3.5 text-[#f3ce89]" />}
        <span>{inRoom ? `Party · ${playerCount}` : "Party"}</span>
      </button>
    </div>
  );
}