import { Vector3 } from "three";
import type { Sound } from "./engine/sound.ts";
import { CALL } from "./life/bugler.ts";
import type { LifeEvent } from "./life/life.ts";
import { Rival } from "./life/rival.ts";
import type { Award, Target } from "./life/score.ts";
import type { SnowTrick } from "./life/snowboard.ts";
import type { SurfTrick } from "./life/surfboard.ts";
import type { MapPlan } from "./maps/map-plan.ts";
import type { Pigeon } from "./pigeon/pigeon.ts";
import type { Hud } from "./ui/hud.ts";
import {
  BEAR_COMPLAINTS,
  BEAR_NOTICED,
  BITE_LABELS,
  BOARDED_LABEL,
  BUGLER_COMPLAINTS,
  complaintsAbout,
  COURSE_FAILED,
  courseLabels,
  CRASH_LABELS,
  DODGED_LABEL,
  FALSE_START,
  hitLabels,
  LAJKONIK_COMPLAINTS,
  lossComplaints,
  MOUNTED_LABEL,
  NEAR_MISS_LABEL,
  PHOTOBOMB_LABELS,
  pick,
  PROCESSION_STARTED,
  RACE_LOST,
  RACE_STARTED,
  raceAnnouncement,
  raceLabels,
  raceResult,
  remarkOf,
  SELLER_CALLS,
  SELLER_CAME,
  SHARK_AHEAD,
  SHARK_CRIES,
  SHARK_ESCAPE_LABELS,
  SHARKS_CAME,
  SHOO_LABELS,
  SMILE_CALLS,
  SNOWBALL_LABELS,
  SOLD_OUT_CALLS,
  SPAT_LABELS,
  STRAPPED_LABEL,
  STRIPPED_LABELS,
  SUNBATHER_COMPLAINTS,
  SWIMMER_COMPLAINTS,
  THEFT_LABELS,
  TRICK_LABELS,
  WIPEOUT_LABELS,
} from "./ui/texts.ts";

const POINTS_COLOR = "#ffe27a";
/** Birds of one group leave at once; hearing a few of them is enough. */
const FLUTTER_PAUSE = 0.09;
/** Baubles that break together sound like one. */
const SHATTER_PAUSE = 0.06;
const COO_PAUSE = [7, 18] as const;
/** Seconds that the result of a race can be read. */
const RESULT_TIME = 6;

/** Boards on water and snow do not clack. */
const QUIET_TRICKS = new Set<string>(["wave", "spin", "slalom", "under", "air", "twist", "backflip", "descent"] satisfies (SurfTrick | SnowTrick)[]);

/** Those who have something of their own to say about a dropping. */
const COMPLAINTS: Partial<Record<Target, string[]>> = {
  bugler: BUGLER_COMPLAINTS,
  lajkonik: LAJKONIK_COMPLAINTS,
  whiteBear: BEAR_COMPLAINTS,
  swimmer: SWIMMER_COMPLAINTS,
  sunbather: SUNBATHER_COMPLAINTS,
};

type Hit = Extract<LifeEvent, { type: "hit" }>;

/** Turns what happens in the game into texts and sounds. */
export class Feedback {
  private readonly hud: Hud;
  private readonly sound: Sound;
  private readonly plan: MapPlan;
  private beats = 0;
  private untilFlutter = 0;
  private untilShatter = 0;
  private untilCoo = 4;

  constructor(hud: Hud, sound: Sound, plan: MapPlan) {
    this.hud = hud;
    this.sound = sound;
    this.plan = plan;
  }

  /** What the pigeon itself did during the last step. */
  hearPigeon(pigeon: Pigeon, dt: number): void {
    const { body, beats } = pigeon;
    const { sound } = this;

    if (beats !== this.beats) {
      this.beats = beats;
      sound.flap(0.75 + body.strength * 0.25);
    }

    for (const { type } of body.events) {
      if (type === "tookOff") {
        sound.takeOff();
      } else if (type === "landed") {
        sound.land();
      } else {
        sound.bump();
      }
    }

    this.untilCoo -= body.mode === "grounded" ? dt : 0;

    if (this.untilCoo <= 0) {
      const [shortest, longest] = COO_PAUSE;
      this.untilCoo = shortest + Math.random() * (longest - shortest);

      sound.callOf(this.plan.species.id);
    }
  }

  show(events: readonly LifeEvent[], dt: number): void {
    this.untilFlutter = Math.max(0, this.untilFlutter - dt);
    this.untilShatter = Math.max(0, this.untilShatter - dt);

    // Losing something to eat hurts more than a dirty head.
    const robbed = new Set(events.flatMap((event) => (event.type === "lostSnack" ? [event.person] : [])));

    for (const event of events) {
      if (event.type === "hit") {
        this.showHit(event, robbed);
      } else {
        this.showOne(event);
      }
    }
  }

  private showOne(event: Exclude<LifeEvent, Hit>): void {
    const { hud, sound } = this;

    switch (event.type) {
      case "bite":
        sound.peck();
        hud.popup(`+${event.award.points}`, above(event.position, 0.35), "small", POINTS_COLOR);
        break;

      case "dropped":
        sound.drop();
        break;

      case "empty":
        sound.empty();
        break;

      case "nearMiss":
        sound.whoosh();
        hud.popup(`${NEAR_MISS_LABEL} +${event.award.points}`, above(event.position, 0.3), "small", POINTS_COLOR);
        break;

      case "snowball":
        sound.snowball(event.position);
        hud.popup(pick(SNOWBALL_LABELS), above(event.position, 0.4), "speech");
        break;

      case "dodged":
        sound.whoosh();
        hud.popup(`${DODGED_LABEL} +${event.award.points}`, above(event.position, 0.3), "small", POINTS_COLOR);
        break;

      case "mounted":
        sound.clack();
        hud.popup(MOUNTED_LABEL, above(event.position, 0.4), "speech");
        break;

      case "boarded":
        sound.splash();
        hud.popup(BOARDED_LABEL, above(event.position, 0.4), "speech");
        break;

      case "strapped":
        sound.snowball(event.position);
        hud.popup(STRAPPED_LABEL, above(event.position, 0.4), "speech");
        break;

      case "touchedDown":
        sound.snowball(event.position);
        break;

      case "jumped":
        sound.whoosh();
        break;

      case "splashed":
        sound.splash();
        break;

      case "wipedOut":
        sound.splash();
        hud.popup(pick(WIPEOUT_LABELS), above(event.position, 0.4), "speech");
        break;

      case "sharksCame":
        hud.notice(SHARKS_CAME);
        break;

      case "swimmerFled":
        hud.popup(pick(SHARK_CRIES), above(event.position, 0.45), "speech");
        break;

      case "sharkAhead":
        hud.popup(SHARK_AHEAD, event.position, "speech");
        break;

      case "sharkBit":
        sound.splash();
        sound.bump();
        hud.popup(pick(BITE_LABELS), above(event.position, 1), "speech");
        break;

      case "sharkSpat":
        hud.popup(pick(SPAT_LABELS), above(event.position, 0.5), "speech");
        break;

      case "sharkMissed":
        sound.whoosh();
        sound.points(1);
        hud.popup(`${worth(event.award)} ${pick(SHARK_ESCAPE_LABELS)}`, above(event.position, 1), "points", POINTS_COLOR);
        break;

      case "ollie":
      case "rolled":
        sound.clack();
        break;

      case "trick":
        this.showTrick(event);
        break;

      case "crashed":
        sound.bump();
        hud.popup(pick(CRASH_LABELS), above(event.position, 0.4), "speech");
        break;

      case "left":
        break;

      case "bumpedPerson":
      case "caught":
        sound.bump();
        break;

      case "lostSnack":
        sound.yell(event.position, event.person.size);
        hud.popup(pick(lossComplaints(event.kind)), above(event.position, 0.45), "speech");
        break;

      case "stolen":
        sound.yell(event.position, event.person.size);
        sound.points(event.award.multiplier);
        hud.popup(pick(lossComplaints(event.kind)), above(event.position, 0.45), "speech");
        hud.popup(`${worth(event.award)} ${pick(THEFT_LABELS[event.kind])}`, above(event.position, 1.1), "points", POINTS_COLOR);
        break;

      case "chasedAway":
        sound.bump();
        hud.popup(pick(SHOO_LABELS), above(event.position, 0.5), "speech");
        break;

      case "birdLeft":
        if (this.untilFlutter === 0) {
          this.untilFlutter = FLUTTER_PAUSE;
          sound.flutter(event.position);
        }

        break;

      case "baubleBroke":
        if (this.untilShatter === 0) {
          this.untilShatter = SHATTER_PAUSE;
          sound.shatter(event.position);
        }

        hud.popup(`+${event.award.points}`, above(event.position, 0.3), "small", POINTS_COLOR);
        break;

      case "treeStripped":
        sound.finish(true);
        hud.popup(`+${event.award.points} ${pick(STRIPPED_LABELS)}`, above(event.position, 1), "points", POINTS_COLOR);
        break;

      case "hoof":
        sound.hoof(event.position);
        break;

      case "ringPassed":
        sound.chime(event.index);
        hud.popup(`+${event.award.points}`, event.position, "small", POINTS_COLOR);
        break;

      case "courseFinished":
        sound.finish(true);
        hud.popup(`+${event.award.points} ${pick(courseLabels(this.plan.words))}`, event.position, "points", POINTS_COLOR);
        break;

      case "courseFailed":
        sound.fail();
        hud.notice(COURSE_FAILED);
        break;

      case "raceAnnounced":
        hud.notice(raceAnnouncement(this.plan.race!.words));
        break;

      case "raceCounted":
        sound.tick();
        hud.popup(`${event.count}`, above(event.position, 0.9), "points", POINTS_COLOR);
        break;

      case "raceStarted":
        sound.points(5);
        hud.popup(RACE_STARTED, above(event.position, 0.9), "points", POINTS_COLOR);
        break;

      case "falseStart":
        sound.empty();
        hud.notice(FALSE_START);
        break;

      case "raceFinished":
        sound.finish(event.place === 1);
        hud.popup(`${event.award.points > 0 ? `+${event.award.points} ` : ""}${pick(raceLabels(event.place, this.plan.race!.words))}`, event.position, "points", POINTS_COLOR);
        hud.notice(raceResult(event.place, event.time, event.isRecord), RESULT_TIME);
        break;

      case "raceLost":
        sound.fail();
        hud.notice(RACE_LOST);
        break;

      case "remark": {
        const text = remarkOf(event.rival, event.topic);

        if (text) {
          hud.popup(text, above(event.position, 0.5), "speech");
        }

        break;
      }

      case "processionStarted":
        hud.notice(PROCESSION_STARTED);
        break;

      case "bearNoticed":
        hud.notice(BEAR_NOTICED);
        break;

      case "smile":
        hud.popup(pick(SMILE_CALLS), above(event.position, 0.35), "speech");
        break;

      case "photobomb":
        void sound.shutter();
        sound.points(event.award.multiplier);
        hud.popup(`${worth(event.award)} ${pick(PHOTOBOMB_LABELS)}`, above(event.position, 0.6), "points", POINTS_COLOR);
        break;

      case "sellerCame":
        hud.notice(SELLER_CAME);
        break;

      case "sellerCalled":
        hud.popup(pick(event.isSoldOut ? SOLD_OUT_CALLS : SELLER_CALLS), above(event.position, 0.45), "speech");
        break;

      case "note":
        sound.fiddle(event.pitch, event.length, event.position);
        break;

      case "drum":
        sound.drum(event.position);
        break;

      case "callStarted":
        sound.startCall(CALL, event.position);
    }
  }

  private showTrick({ trick, position, award }: Extract<LifeEvent, { type: "trick" }>): void {
    const { hud, sound } = this;

    if (trick === "fountain") {
      sound.splash();
    } else if (!QUIET_TRICKS.has(trick)) {
      sound.clack();
    }

    // Jumping down is a small thing unless it belongs to a row.
    if (trick !== "down" || award.multiplier > 1) {
      sound.points(award.multiplier);
    }

    hud.popup(`${worth(award)} ${pick(TRICK_LABELS[trick])}`, above(position, 0.5), trick === "down" ? "small" : "points", POINTS_COLOR);
  }

  private showHit({ by, target, position, award, person }: Hit, robbed: ReadonlySet<Hit["person"]>): void {
    const { hud, sound } = this;
    const isBugler = target === "bugler";

    if (by === "dropping") {
      sound.splat(position);
    } else {
      sound.bump();
    }

    if (isBugler) {
      sound.stopCall(true);
    }

    if (person instanceof Rival) {
      sound.flutter(position);
      hud.popup(remarkOf(person.character.id, "hit"), above(position, 0.45), "speech");
    } else if (person && !robbed.has(person)) {
      sound.yell(position, person.size);
      hud.popup(pick(COMPLAINTS[target] ?? complaintsAbout(this.plan.species.id)), above(position, 0.45), "speech");
    }

    if (award.points > 0) {
      sound.points(award.multiplier);
      hud.popup(`${worth(award)} ${pick(hitLabels(target, this.plan.words))}`, above(position, person ? 1.1 : 0.6), "points", POINTS_COLOR);
    }
  }
}

/** "+80 ×2" */
const worth = ({ points, multiplier }: Award): string => `+${points}${multiplier > 1 ? ` ×${multiplier}` : ""}`;

function above(position: Vector3, height: number): Vector3 {
  return position.clone().setY(position.y + height);
}
