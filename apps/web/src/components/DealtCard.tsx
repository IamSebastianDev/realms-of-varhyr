import { useEffect } from "react";
import type { CardDefinition } from "@realms/contracts";
import { ArtCard } from "@realms/ui/CardPresentation";
import { useHand } from "./SolidCard";

/** A card that is laid down with its sleeve up and turns over after `wait` milliseconds. */
export function DealtCard({
  card,
  sleeve,
  wait,
  reduced,
  className,
}: {
  card: CardDefinition;
  /** The picture on its back. */
  sleeve: string;
  wait: number;
  reduced: boolean;
  className?: string;
}) {
  const hold = useHand(0, reduced, 1, reduced ? 0 : Math.PI),
    turn = hold?.turn;
  useEffect(() => {
    if (!turn) return;
    const timer = window.setTimeout(() => turn(0), wait);
    return () => window.clearTimeout(timer);
  }, [turn, wait]);
  return (
    <ArtCard
      card={card}
      reduced={reduced}
      className={className}
      held={hold?.hand}
      back={hold ? sleeve : undefined}
    />
  );
}
