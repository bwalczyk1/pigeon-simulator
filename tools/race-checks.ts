/** Checks of the race, which every map has; run by browser-checks.ts. */
import { Vector3 } from "three";
import { RACE_PLACES } from "../src/life/score.ts";
import { SEASON } from "../src/world/season.ts";
import { expect, game, withoutRecord } from "./browser-game.ts";

const { pigeon, view, life, world } = game;
const { body } = pigeon;

/** Whether sharks wait on the way to a ring. */
const isAboveSharks = ({ x, z }: Vector3) => (world.plan.race?.sharks ?? []).some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 45);

/** `stage` is the beginning of their names, the one of a row in docs/verification.md. */
export const raceChecks = (stage: string): Record<string, () => string> => ({
  [`${stage} nothing stands in the way of the race`]() {
    game.simulate(0.1);
    const race = life.race!;
    const { collider } = world;
    const places = [race.seat.position.clone().add(new Vector3(0, 1, 0)), ...race.rings.map(({ position }) => position)];

    // From ring to ring as the crow flies, for a bird that is not in the very middle.
    for (const [i, to] of places.slice(1).entries()) {
      const way = to.clone().sub(places[i]);
      const length = way.length();
      const side = new Vector3(-way.z, 0, way.x).normalize();
      // Small rings hang where there is less room.
      const margin = Math.min(0.6, ...race.rings.slice(Math.max(0, i - 1), i + 1).map(({ radius }) => radius * 0.3));

      for (const across of [-margin, 0, margin]) {
        for (let along = 0; along < length; along += 0.4) {
          const at = places[i].clone().addScaledVector(way, along / length).addScaledVector(side, across);
          expect(!collider.sphereContact(at, 0.35), `something stands before ring ${i + 1}, at ${at.toArray().map((value) => value.toFixed(1)).join(" ")}`);
        }
      }
    }

    // The ways of the rivals, from their left edge to the right one.
    for (const { track, character } of race.rivals) {
      for (let way = 4; way < track.length - 4; way += 0.4) {
        const apart = Math.min(way, track.length - way, ...track.stops.map((stop) => Math.abs(stop.way - way)));

        if (apart < 2) {
          continue;
        }

        const direction = track.directionAt(way);
        const side = new Vector3(-direction.z, 0, direction.x).normalize();
        const room = track.roomAt(way) * Math.min(1, (apart / 14) ** 2);

        for (const lane of [-1, 0, 1]) {
          const at = track.at(way).addScaledVector(side, lane * room);
          expect(!collider.sphereContact(at, 0.2), `${character.id} flies into something at ${at.toArray().map((value) => value.toFixed(1)).join(" ")}`);
        }
      }
    }

    return `${race.rings.length} rings, ${race.rivals.map(({ track }) => track.length.toFixed(0)).join(", ")} m`;
  },

  [`${stage} the race begins on the stage and can be won`]() {
    return withoutRecord(() => {
      game.play();
      const race = life.race!;
      const { stage, seat } = race;
      const isOnIt = ({ x, z }: { x: number; z: number }) => Math.hypot(x - stage.x, z - stage.z) < 1.9;

      const sitDown = () => {
        body.place(new Vector3(seat.position.x, stage.y + 0.6, seat.position.z), seat.yaw);
        view.yaw = seat.yaw;
        game.simulate(1.2, "KeyS");
        expect(body.mode === "grounded" && race.isOnStage(body.position), `${body.mode} at ${body.position.toArray().join(" ")}`);
      };

      sitDown();
      expect(race.state === "counting", `${race.state} after sitting down`);
      game.simulate(0.3, "Space");
      expect(race.state === "closed" && race.rivals.every(({ isHome }) => isHome), "no false start");
      game.simulate(2);
      sitDown();
      expect(life.crowd.people.every((person) => !isOnIt(person)), "somebody walks on the stage");

      for (let i = 0; i < 60 * 5 && !race.isRunning; i++) {
        game.simulate(1 / 60);
      }

      expect(race.isRunning && life.stamina.energy > 0.95, `${race.state}, energy ${life.stamina.energy}`);
      const before = life.score.points;
      let worst = 0;

      for (let i = 0; i < 60 * 150 && race.isRunning; i++) {
        const way = race.next!.position.clone().sub(body.position);
        // Above the sharks, but still inside of the rings.
        way.y += isAboveSharks(race.next!.position) ? 1.5 : 0;
        view.yaw = Math.atan2(-way.x, -way.z);
        view.pitch = Math.atan2(way.y, Math.hypot(way.x, way.z)) + 0.04;
        SEASON.time.value += 1 / 60;
        game.simulate(1 / 60, body.mode === "flying" ? "KeyW" : "Space");
        worst = race.isRunning && race.time > 5 ? Math.max(worst, race.place) : worst;
      }

      const points = life.score.points - before;
      expect(race.passed === race.rings.length, `${race.passed} of ${race.rings.length} rings after ${race.time.toFixed(0)} s`);
      expect(points >= RACE_PLACES[2], `${points} points`);
      expect(game.records.race === race.time, "the time was not kept");
      const { time } = race;
      game.simulate(45);
      expect(race.rivals.every(({ isHome }) => isHome) && race.rivals.every(isOnIt), "not all rivals came back");

      return `${time.toFixed(1)} s and ${points} points, place ${worst} at worst`;
    });
  },
});
