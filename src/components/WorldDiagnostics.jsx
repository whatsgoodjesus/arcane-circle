import { useEffect, useState } from "react";
import { clearNotes, readNotes, subscribeNotes } from "@/lib/worldDiagnostics";

// Temporary: shows the shared-world stages in the draft preview only. The editor preview
// embeds the app in an iframe, while the published app runs top-level, so this panel never
// appears on the live site. It renders stage names and outcomes only: no token, no name,
// no account data.
export default function WorldDiagnostics({ visible = true }) {
  const [lines, setLines] = useState([]);
  const [open, setOpen] = useState(false);
  const [embedded, setEmbedded] = useState(false);

  useEffect(() => {
    setEmbedded(window.self !== window.top);
    const sync = () => setLines(readNotes());
    sync();
    return subscribeNotes(sync);
  }, []);

  if (!embedded) return null;

  return (
    <div
      aria-hidden={!visible}
      className={`pointer-events-none fixed bottom-2 right-2 z-[70] w-[min(76vw,23rem)] rounded-lg border border-[#f3ce89]/40 bg-[#0a1025]/95 p-2 font-mono text-[11px] leading-snug text-[#fff0c9] shadow-lg ${
        visible ? "" : "hidden"
      }`}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[#f3ce89]">world stages · draft preview</span>
        <span className="flex shrink-0 gap-2">
          <button type="button" className="pointer-events-auto text-[#86f6ff]" onClick={() => setOpen((value) => !value)}>
            {open ? "hide" : "show"}
          </button>
          <button
            type="button"
            className="pointer-events-auto text-[#86f6ff]"
            onClick={() => {
              clearNotes();
              setLines([]);
            }}
          >
            clear
          </button>
        </span>
      </div>
      {open ? (
        <ol className="pointer-events-none max-h-24 space-y-0.5 overflow-y-auto sm:pointer-events-auto sm:max-h-40">
          {lines.length === 0 ? <li className="text-[#9db0cf]">waiting for the game frame…</li> : null}
          {lines.map((line, index) => (
            <li key={`${line.at}-${index}`} className="flex gap-2">
              <span className="shrink-0 text-[#9db0cf]">
                {new Date(line.at).toLocaleTimeString("en-US", { hour12: false })}
              </span>
              <span className="shrink-0 text-[#86f6ff]">{line.stage}</span>
              <span className="min-w-0 flex-1 break-words">{line.detail}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}