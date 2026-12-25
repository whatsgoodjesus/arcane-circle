import { ArtPane } from "./ArtPane";
import { GameBackdrop } from "./GameBackdrop";
import { GameSprite } from "./GameIcons";

// The entry screens are the game's own title composition: its captured title scene (full-bleed
// behind the panel on a phone, a framed art pane in the brand column on a wide screen), the
// game's logo and gold flourish, and its dialog panel carrying the real form. On a wide screen
// the brand sits left and the panel right, the way the game's home menu sits over the world; on
// a phone they stack. The scene is decorative, the panel is the form, and the panel carries the h1.
export function AuthLayout({ icon: Icon, title, subtitle, footer, children }) {
  return (
    <div className="arcane-auth ac-gate">
      <GameBackdrop />
      <GameSprite />
      <div className="ac-gate__inner">
        <div className="ac-gate__brand">
          <img
            className="ac-brand__logo"
            src="/arcanecircle-logo.webp"
            alt="Arcane Circle"
            decoding="async"
          />
          <div className="ac-flourish" aria-hidden="true">
            <b />
            <strong>✦</strong>
            <b />
          </div>
          <ArtPane />
          <p className="ac-gate__tagline">The circle is open. Your wizard waits inside.</p>
        </div>

        <main className="ac-panel">
          {Icon ? <Icon className="ac-headicon" aria-hidden="true" /> : null}
          <h1 className="ac-title">{title}</h1>
          {subtitle ? <p className="ac-sub">{subtitle}</p> : null}
          <div className="ac-panel__body">{children}</div>
          {footer ? <p className="ac-panel__foot">{footer}</p> : null}
        </main>
      </div>
    </div>
  );
}