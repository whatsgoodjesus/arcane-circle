import { Image } from "@/components/ui/image";
import { TITLE_SCENE } from "./GameBackdrop";

// The same title capture, shown the way the game frames its own art: a bordered pane beside
// the panel on a wide screen, where the whole scene fits without cropping. Decorative only,
// so it is hidden from assistive tech and holds nothing focusable; the panel still carries
// the heading and the form. Hidden below 900px, where the capture is the backdrop instead.
export function ArtPane() {
  return (
    <div className="ac-art" aria-hidden="true">
      <Image src={TITLE_SCENE} alt="" loading="eager" decoding="async" draggable={false} />
    </div>
  );
}