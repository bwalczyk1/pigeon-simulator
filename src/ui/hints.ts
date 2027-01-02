import type { Stamina } from "../life/stamina.ts";
import type { PigeonBody } from "../pigeon/pigeon-body.ts";
import type { Species } from "../pigeon/species.ts";
import { BIRDS } from "./texts.ts";

export interface Situation {
  body: Pick<PigeonBody, "mode" | "speed">;
  stamina: Pick<Stamina, "isHungry" | "droppings">;
  eating: boolean;
  flapping: boolean;
  usesTouch: boolean;
  species: Species["id"];
  /** How fast the air rises around the bird, in metres per second, and what there is to say about it. */
  updraft: number;
  wind?: string;
  /** The stage of a race that the player does not know yet is close, or somebody is counting there. */
  race: "near" | "counting" | null;
  /** On a snowboard instead of any other one. */
  onSnow?: boolean;
}

/** Seconds on the ground before the way back into the air is explained. */
const IDLE_TIME = 4;
/** Seconds of flapping after which the player knows how to fly. */
const LEARNING_TIME = 3;
/** Seconds on the skateboard in which it is explained. */
const SKATING_TIME = 9;
/** The same for the wind, which has to be this strong to be noticed. */
const SOARING_TIME = 7;
const STRONG_WIND = 1.4;
/** The same for the stage where a race begins. */
const INVITING_TIME = 10;

/** Finds a text for the lower edge of the screen that helps right now. */
export class Hints {
  /** What the player has done so far, so that nothing is explained twice. */
  private flapped = 0;
  private hasTakenOff = false;
  private wasGrounded = false;
  /** Seconds on the ground without doing anything useful there. */
  private waiting = 0;
  private skated = 0;
  private soared = 0;
  private invited = 0;

  /** Call once per frame. Returns an empty text when everything is clear. */
  choose({ body, stamina, eating, flapping, usesTouch, species, updraft, wind, race, onSnow }: Situation, dt: number): string {
    const grounded = body.mode === "grounded" || body.mode === "swimming";
    this.flapped += flapping ? dt : 0;
    this.hasTakenOff ||= this.wasGrounded && body.mode === "flying";
    this.wasGrounded = grounded;
    // Whoever touched the ground by accident keeps the key for flapping pressed and walks.
    const isWaiting = grounded && !eating && (body.speed < 0.2 || !this.hasTakenOff);
    this.waiting = isWaiting ? this.waiting + dt : 0;

    if (body.mode === "held") {
      return usesTouch ? "Złapane! Stukaj w ekran, aby się wyrwać" : "Złapane! Wciskaj spację lub klikaj, aby się wyrwać";
    }

    if (body.mode === "riding") {
      this.skated += dt;

      if (this.skated > SKATING_TIME) {
        return "";
      }

      if (onSnow) {
        return usesTouch ? "Przytrzymaj: szybciej. Na skoczni dotknij: obrót" : "W: szybciej, S: hamulec. Na skoczni spacja: obrót, W + spacja: salto";
      }

      return usesTouch
        ? "Przytrzymaj: jazda. Dotknij: skok, a w powietrzu: odlot"
        : "W: jazda, S: hamulec, spacja: skok, a w powietrzu: odlot";
    }

    if (race === "counting") {
      // Whoever takes off now has to wait again.
      return "Spokojnie, zaraz start…";
    }

    if (this.waiting > IDLE_TIME) {
      return usesTouch ? "Dotknij ekranu, aby wystartować" : "Spacja lub klik: start";
    }

    if (!grounded && this.flapped < LEARNING_TIME) {
      return usesTouch
        ? "Przytrzymaj palec, aby machać skrzydłami. Przesuwaj, aby skręcać."
        : "Przytrzymaj W lub lewy przycisk, aby machać skrzydłami";
    }

    if (wind && !grounded && updraft > STRONG_WIND && this.soared < SOARING_TIME) {
      this.soared += dt;

      return wind;
    }

    if (race === "near" && this.invited < INVITING_TIME) {
      this.invited += dt;

      return `Wyląduj na podeście między ${BIRDS[species].between}, aby się z nimi ścigać`;
    }

    if (stamina.droppings === 0) {
      return "Brak amunicji. Wyląduj przy jedzeniu i najedz się";
    }

    return stamina.isHungry ? `${BIRDS[species].hungry} słabiej macha. Znajdź coś do jedzenia` : "";
  }
}
