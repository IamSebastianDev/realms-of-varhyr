import { useEffect, useRef, useState, type AnimationEvent } from "react";
import { ArrowRight, Volume2 } from "lucide-react";
import { t as msg, useLanguage } from "@realms/ui/i18n";
import { usePreferences } from "@realms/ui/preferences";
import { BurnEmbers } from "../features/match/components/BurnEmbers";
import { beginLoading, useMenuProgress } from "../lib/assets";

/** The way in. While the menu loads, a line fills under the title; when all of it is there, the door takes its place. */
export function TitleScreen({ enter, gone }: { enter: () => void; gone: () => void }) {
  useLanguage();
  const preferences = usePreferences(),
    progress = useMenuProgress(),
    [leaving, setLeaving] = useState(false),
    ready = progress >= 1,
    door = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    beginLoading();
    // The page itself painted the valley until now (index.html).
    document.getElementById("first-paint")?.remove();
  }, []);
  useEffect(() => {
    if (ready) door.current?.focus();
  }, [ready]);
  useEffect(() => {
    if (!leaving) return;
    // The animation says when it is over; should it never run, this does.
    const timer = setTimeout(gone, 900);
    return () => clearTimeout(timer);
  }, [leaving, gone]);
  return (
    <section
      className="realm-splash"
      data-phase={leaving ? "leaving" : ready ? "ready" : "loading"}
      role="dialog"
      aria-modal="true"
      aria-label={msg("Welcome to Realms of Varhyr")}
      onAnimationEnd={(event: AnimationEvent) => {
        if (leaving && event.target === event.currentTarget) gone();
      }}
    >
      <div className="splash-content">
        <p className="splash-kicker">REALMS OF</p>
        <h1>VARHYR</h1>
        <p className="splash-story">{msg("Your next story begins here.")}</p>
        <div className="splash-door">
          {ready ? (
            <button
              ref={door}
              className="gold-button start-play splash-play"
              data-autofocus="true"
              disabled={leaving}
              onKeyDown={(event) => {
                event.currentTarget.removeAttribute("data-autofocus");
              }}
              onClick={() => {
                enter();
                setLeaving(true);
              }}
            >
              <BurnEmbers />
              <span>{msg("Enter the realm")}</span>
              <ArrowRight size={21} />
            </button>
          ) : (
            <div
              className="loading-line"
              role="progressbar"
              aria-label={msg("Loading")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <i style={{ transform: `scaleX(${progress})` }} />
            </div>
          )}
        </div>
        <p className="splash-audio">
          {(preferences.music || preferences.sound) && (
            <>
              <Volume2 size={13} />
              {msg("Enter with sound")}
              <span>·</span>
            </>
          )}
          {msg("Music and sound can be adjusted in Settings.")}
        </p>
      </div>
    </section>
  );
}
