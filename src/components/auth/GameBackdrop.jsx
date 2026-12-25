import { Image } from "@/components/ui/image";

// The entry screens sit over a still captured from the game's own title scene: its castle, its
// moon, its wizard on the stone platform. One image, never a running game, so moving between
// sign in, registration and recovery costs a decode instead of booting the whole 4.6 MB game
// and a WebGL context again. Nothing here plays audio, reads or writes a save, or opens a world
// socket, and there is no frame, timer or context left behind to tear down.
export const TITLE_SCENE = "/arcane-title-scene.webp";

export function GameBackdrop() {
  return (
    <div className="ac-backdrop" aria-hidden="true">
      <Image
        src={TITLE_SCENE}
        alt=""
        className="ac-backdrop__scene"
        loading="eager"
        decoding="async"
        draggable={false}
      />
    </div>
  );
}