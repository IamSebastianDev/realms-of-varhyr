import { Search } from "lucide-react";
import { t as msg } from "@realms/ui/i18n";
import "./look-button.css";

/** Opens a card for a finger, on tiles where a tap already does something else. A mouse has no need of it: its pointer opens the panel. */
export function LookButton({ name, look }: { name: string; look: () => void }) {
  return (
    <button
      type="button"
      className="look-button"
      aria-label={msg("Inspect {v0}", { v0: name })}
      onClick={(event) => {
        event.stopPropagation();
        look();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <Search size={16} />
    </button>
  );
}
