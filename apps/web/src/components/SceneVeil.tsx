import { t as msg, useLanguage } from "@realms/ui/i18n";
import { useVeil } from "../lib/veil";

/** Lies over the game while the next scene is still on its way. */
export function SceneVeil() {
  useLanguage();
  if (!useVeil()) return null;
  return (
    <div className="scene-veil" role="status">
      <span className="loading-line is-endless" aria-hidden="true">
        <i />
      </span>
      <p>{msg("Loading")}</p>
    </div>
  );
}
