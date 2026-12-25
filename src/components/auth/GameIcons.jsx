// ArcaneCircle's own icon geometry, lifted from the game's inline SVG sprite so the entry
// screens draw the same compass, book and portal marks the world uses. Ids are prefixed
// ac-sym- so they cannot collide with anything else on the page.
export function GameSprite() {
  return (
    <svg className="ac-sprite" aria-hidden="true" focusable="false">
      <defs>
        <symbol id="ac-sym-compass" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="9" />
          <path d="m17 6-3 8-8 4 4-8zM2 12h3m14 0h3M12 2v3m0 14v3" />
        </symbol>
        <symbol id="ac-sym-book" viewBox="0 0 24 24">
          <path d="M12 7Q8 4 2 5v13q6-1 10 2 4-3 10-2V5q-6-1-10 2v13" />
        </symbol>
        <symbol id="ac-sym-portal" viewBox="0 0 24 24">
          <ellipse cx="12" cy="12" rx="8" ry="10" />
          <ellipse cx="12" cy="12" rx="4" ry="6" />
        </symbol>
      </defs>
    </svg>
  );
}

export function GameIcon({ name, className = "" }) {
  return (
    <svg className={`ac-gameicon ${className}`.trim()} aria-hidden="true" focusable="false">
      <use href={`#ac-sym-${name}`} />
    </svg>
  );
}