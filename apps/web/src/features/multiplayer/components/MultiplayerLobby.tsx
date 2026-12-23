import { resolveCardBack } from "../../card-backs/stores/cardBackStore";
import { t as msg, useLanguage } from "@realms/ui/i18n";
import { updateProfile } from "../../profile/stores/profile";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Copy, Radio, Users } from "lucide-react";
import { registry } from "@realms/content";
import { validateDeck } from "@realms/core";
import { missingDeckCopies } from "../../collection/lib/collection";
import { useCollection } from "../../collection/stores/collectionStore";
import { RtcRoom, normalizeRoomCode, validRoomCode } from "../lib/RtcRoom";
import { useRoom } from "../hooks/useRoom";
import { LiveMatchSession } from "../../match/session/MatchSession";

type DeckChoice = { id: string; name: string; cards: string[]; back?: string };
export function MultiplayerLobby({
  decks,
  selected,
  onStart,
  deckButton,
}: {
  decks: DeckChoice[];
  selected: string;
  onStart: (session: LiveMatchSession) => void;
  /** Shows the deck and opens the choice of another one. */
  deckButton: ReactNode;
}) {
  useLanguage();
  const { collection } = useCollection();
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem("varhyr-player-name") || msg("Wanderer");
    } catch {
      return msg("Wanderer");
    }
  });
  const [code, setCode] = useState(""),
    [room, setRoom] = useState<RtcRoom | null>(null),
    [creating, setCreating] = useState(false),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(false);
  const state = useRoom(room),
    roomRef = useRef<RtcRoom | null>(null),
    handedOff = useRef(false),
    mounted = useRef(true);
  const chosen = decks.find((deck) => deck.id === selected);
  const errors = chosen
    ? [
        ...validateDeck(chosen.cards, registry),
        ...(missingDeckCopies(chosen.cards, collection.counts).length
          ? [msg("You do not own all copies in this deck.")]
          : []),
      ]
    : [msg("Choose a deck.")];
  const ready = !errors.length && !!name.trim() && !creating;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (!handedOff.current) roomRef.current?.leave();
    };
  }, []);
  useEffect(() => {
    if (room && state.snapshot && !handedOff.current) {
      handedOff.current = true;
      const session = new LiveMatchSession(room);
      if (chosen) session.played = { id: chosen.id, name: chosen.name, cards: chosen.cards };
      onStart(session);
    }
  }, [room, state.snapshot, onStart, chosen]);
  async function connect(role: "host" | "guest") {
    if (!ready || !chosen) return;
    setCreating(true);
    setError("");
    try {
      updateProfile({ name });
      const next =
        role === "host"
          ? await RtcRoom.host(name.trim(), chosen, resolveCardBack(chosen.back))
          : await RtcRoom.join(code, name.trim(), chosen, resolveCardBack(chosen.back));
      if (!mounted.current) {
        next.leave();
        return;
      }
      roomRef.current = next;
      setRoom(next);
    } catch (cause) {
      if (mounted.current)
        setError(cause instanceof Error ? cause.message : msg("Could not create the room."));
    } finally {
      if (mounted.current) setCreating(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(state.code);
      setCopied(true);
    } catch {
      setError(msg("Select the room code and copy it with your keyboard."));
    }
  }
  function cancel() {
    room?.leave();
    roomRef.current = null;
    setRoom(null);
    setCopied(false);
    setError("");
  }
  return (
    <div className="multiplayer-page">
      {!room ? (
        <>
          <div className="online-self">
            <label>
              <span>{msg("Your name")}</span>
              <input
                aria-label={msg("Online player name")}
                value={name}
                maxLength={40}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div>
              <span>{msg("Your deck")}</span>
              {deckButton}
            </div>
          </div>
          {!!errors.length && (
            <p className="online-error" role="status">
              {msg(errors[0])}
            </p>
          )}
          <div className="online-choices">
            <section>
              <h3>{msg("Host a game")}</h3>
              <p>{msg("You get a code for your friend. You take the first turn.")}</p>
              <button
                className="gold-button"
                disabled={!ready}
                onClick={() => void connect("host")}
              >
                <Radio size={18} />
                {creating ? msg("Connecting…") : msg("Host game")}
              </button>
            </section>
            <section>
              <h3>{msg("Join a game")}</h3>
              <input
                className="online-code"
                aria-label={msg("Room code")}
                placeholder={msg("ABCD EFGH")}
                value={code}
                maxLength={18}
                onChange={(event) => setCode(normalizeRoomCode(event.target.value))}
                spellCheck={false}
                autoComplete="off"
              />
              <button
                className="gold-button"
                disabled={!ready || !validRoomCode(code)}
                onClick={() => void connect("guest")}
              >
                <Users size={18} />
                {msg("Join game")}
              </button>
            </section>
          </div>
        </>
      ) : (
        <section className="online-waiting">
          <span className="eyebrow">
            {state.role === "host" ? msg("YOUR ROOM") : msg("JOINING ROOM")}
          </span>
          <div className="online-room-code" aria-label={msg("Room {v0}", { v0: state.code })}>
            {state.code.slice(0, 4)} <span>{state.code.slice(4)}</span>
          </div>
          <p role="status">{msg(state.message)}</p>
          <div className="online-room-actions">
            {state.role === "host" && (
              <button
                className="gold-button"
                disabled={state.phase === "connecting" || state.phase === "error"}
                onClick={() => void copy()}
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}{" "}
                {copied ? msg("Copied") : msg("Copy code")}
              </button>
            )}
            {(state.phase === "disconnected" || state.phase === "error") && (
              <button className="outline-button" onClick={() => room.reconnect()}>
                {msg("Reconnect")}
              </button>
            )}
            <button className="text-button" onClick={cancel}>
              <ArrowLeft size={15} />
              {msg("Back")}
            </button>
          </div>
          {state.role === "host" && <small>{msg("Keep this tab open.")}</small>}
        </section>
      )}
      {error && (
        <p className="online-error" role="alert">
          {msg(error)}
        </p>
      )}
    </div>
  );
}
