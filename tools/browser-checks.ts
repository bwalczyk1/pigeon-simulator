/**
 * Checks of the running game, listed in docs/verification.md. In the console of `npm run dev`:
 *
 *   (await import("/tools/browser-checks.ts")).check()       everything except speed, about 25 seconds
 *   (await import("/tools/browser-checks.ts")).measure()     frame times of a flight around the square
 *
 * The tab has to be visible to measure, because hidden ones draw no frames.
 */
import { Vector3 } from "three";
import type { Meal } from "../src/life/meals.ts";
import { CHILD_SIZE } from "../src/life/person.ts";
import { BAUBLES, RACE_PLACES } from "../src/life/score.ts";
import { passageWays } from "../src/props/passages.ts";
import { BASIN_PLACE } from "../src/props/szczepanski-square.ts";
import { ROUND_TIME } from "../src/round.ts";
import type { PropLayout } from "../src/world/prop-layout.ts";
import { expect, game, heightAt, land, type Result, run, start, wait } from "./browser-game.ts";
import { SOPOT_CHECKS } from "./sopot-checks.ts";

const { pigeon, view, life, world, input } = game;
const { body } = pigeon;

function touch(type: "touchstart" | "touchmove" | "touchend", x: number, y: number): void {
  const target = game.renderer.domElement;
  const finger = new Touch({ identifier: 7, target, clientX: x, clientY: y });
  const down = type === "touchend" ? [] : [finger];
  const init = { bubbles: true, cancelable: true, touches: down, targetTouches: down, changedTouches: [finger] };
  target.dispatchEvent(new TouchEvent(type, init));
}

/** One below the open sky that nobody has eaten from; new ones appear after a while. */
function wholePretzel(): Meal {
  const isOutside = ({ x, y, z }: Meal) => !world.collider.raycast(new Vector3(x, y + 0.2, z), new Vector3(0, 1, 0), 8);

  for (let i = 0; i < 40; i++) {
    const meal = life.meals!.items.find((item) => item.kind === "pretzel" && item.bites === 4 && isOutside(item));

    if (meal) {
      return meal;
    }

    game.simulate(1);
  }

  throw new Error("no pretzel");
}

/** Plays without any record, and leaves the one of the player as it was. */
function withoutRecord<T>(play: () => T): T {
  const key = "pigeon-simulator.records";
  const saved = { text: localStorage.getItem(key), points: game.records.points, combo: game.records.combo, race: game.records.race };
  Object.assign(game.records, { points: 0, combo: 0, race: 0 });
  game.records.submit({ points: 0, combo: 0 });

  try {
    return play();
  } finally {
    game.quit();
    localStorage.removeItem(key);
    Object.assign(game.records, { points: saved.points, combo: saved.combo, race: saved.race });

    if (saved.text !== null) {
      localStorage.setItem(key, saved.text);
    }
  }
}

/** Those of the map of Kraków. Names start with the stage, whose rows in docs/verification.md they cover. */
const CHECKS: Record<string, (layout: PropLayout) => string | Promise<string>> = {
  "1 menu starts, pauses and keeps the course"() {
    game.restart();
    const { yaw } = view;
    game.pause();
    expect(!game.playing, "not paused");
    game.resume();
    expect(game.playing && Math.abs(view.yaw - yaw) < 0.01, "course changed");

    return "playing";
  },

  "2 all tiles are shown"() {
    const { levels } = world.tiles;
    expect(levels.length === 16 && levels.every((level) => level >= 0), `levels ${levels.join("")}`);

    return `levels ${levels.join("")}`;
  },

  "2 landmarks stand where they should"() {
    const heights = { tower: heightAt(-71, 14), basilica: heightAt(115, -14), monument: heightAt(42.3, 12.6) };
    expect(heights.tower > 45 && heights.basilica > 60 && heights.monument > 5, JSON.stringify(heights));

    return Object.entries(heights).map(([name, height]) => `${name} ${height.toFixed(0)} m`).join(", ");
  },

  "3 nothing can be flown through"() {
    // West side of the Cloth Hall, at full speed from ten places.
    let passed = 0;

    for (let i = 0; i < 10; i++) {
      start(40, 6, -30 + i * 5, Math.PI / 2, 25);
      game.simulate(3, "KeyW");
      passed += Number(body.position.x < -35 && body.position.y < 10);
    }

    expect(passed === 0, `${passed} of 10 flights went through`);

    return "0 of 10 flights went through the Cloth Hall";
  },

  "3 the edge of the map pushes back"() {
    start(440, 80, 0, -Math.PI / 2, 20);
    game.simulate(12, "KeyW");
    expect(body.position.x <= world.area.maxX, `x ${body.position.x}`);

    return `stopped at x ${body.position.x.toFixed(0)}`;
  },

  "4 landing on the Cloth Hall, walking and take-off"() {
    // Tries a few places, because the roof has turrets.
    const landed = [-10, -20, 0, 10, 20].some((z) => land(0, heightAt(0, z) + 3, z) && body.position.y > 8);
    expect(landed, "did not land");
    const { y } = body.position;

    expect(land(75, 6, 25), "did not land on the square");
    const from = body.position.clone();
    game.simulate(2, "KeyW");
    const walked = body.position.distanceTo(from);
    expect(walked > 1 && body.mode === "grounded", `walked ${walked} m, ${body.mode}`);
    game.simulate(0.1, "Space");
    expect((body.mode as string) === "flying", "did not take off");

    return `roof at ${y.toFixed(0)} m, walked ${walked.toFixed(1)} m, took off`;
  },

  "4 every touch of the ground is a landing"() {
    // Straight at the paving with beating wings, from level flight to a dive.
    const speeds = [-0.15, -0.5, -1.2].map((pitch) => {
      start(75, 5, 25, 1.25, 16);
      view.pitch = pitch;
      let speed = 0;

      for (let i = 0; i < 240 && body.mode === "flying"; i++) {
        speed = body.speed;
        game.simulate(1 / 60, "KeyW");
      }

      expect(body.mode === "grounded" && body.position.y < 3, `${body.mode} at pitch ${pitch}, ${body.position.y.toFixed(1)} m`);

      return speed.toFixed(0);
    });

    return `landed at ${speeds.join(", ")} m/s`;
  },

  "4 arrows steer and V changes the view"() {
    start(75, 30, 25, 0, 10);
    const { yaw } = view;
    game.simulate(1, "ArrowRight");
    const turned = view.yaw - yaw;
    expect(turned < -1, `turned by ${turned}`);
    game.simulate(0.05, "KeyV");
    expect(view.mode === "first-person", view.mode);
    game.simulate(0.05, "KeyV");
    expect((view.mode as string) === "third-person", view.mode);

    return `turned by ${turned.toFixed(1)} rad in 1 s`;
  },

  "5 the pigeon lands on every kind of model"(layout) {
    const { monument, lamps, cafeUmbrellas, trees, flowerTents, benches, cars, pretzelCarts } = layout;
    const targets = { monument: monument!, lamp: lamps[3], umbrella: cafeUmbrellas[5], tree: trees[2], tent: flowerTents[1], bench: benches[1] };
    const failed: string[] = [];

    for (const [name, at] of Object.entries({ ...targets, cart: pretzelCarts[0], car: cars[20] })) {
      const top = heightAt(at.x, at.z);
      const landed = land(at.x, top + 1.5, at.z);

      if (!landed || body.position.y < at.y + 0.3) {
        failed.push(`${name} (${body.mode}, ${(body.position.y - at.y).toFixed(2)} m)`);
      }
    }

    expect(failed.length === 0, failed.join(", "));

    return "8 of 8";
  },

  "5c the Cloth Hall can be flown through along and across"() {
    // Places in front of the gates.
    const gates = { north: [28, -64.9], south: [-29.7, 40.3], west: [-23.8, -26], east: [18.3, -0.8] } as const;
    const times: string[] = [];

    for (const [from, to] of [["north", "south"], ["south", "north"], ["west", "east"], ["east", "west"]] as const) {
      const [x, z] = gates[from];
      const [endX, endZ] = gates[to];
      const yaw = Math.atan2(x - endX, z - endZ);
      start(x, 4.2, z, yaw, 12);
      // Nobody throws snowballs for a while after a hit, which would end this flight.
      life.snowballs.rest();
      let time = 0;

      for (; time < 20 && Math.hypot(body.position.x - endX, body.position.z - endZ) > 2 && body.mode === "flying"; time += 0.05) {
        view.yaw = Math.atan2(body.position.x - endX, body.position.z - endZ);
        view.pitch = (4.2 - body.position.y) * 0.2;
        game.simulate(0.05, "KeyW");
      }

      const left = Math.hypot(body.position.x - endX, body.position.z - endZ);
      expect(left <= 2, `${from} to ${to}: ${body.mode} ${left.toFixed(0)} m before the end`);
      times.push(`${from} to ${to} ${time.toFixed(0)} s`);
    }

    return times.join(", ");
  },

  "5d the gate and the bridge over Pijarska street are open"() {
    const crossed = passageWays().flatMap((way) => [way, { from: way.to, to: way.from }]).filter(({ from, to }) => {
      const yaw = Math.atan2(from.x - to.x, from.z - to.z);
      start(from.x, from.y, from.z, yaw, 10);
      life.snowballs.rest();

      for (let time = 0; time < 6 && Math.hypot(body.position.x - to.x, body.position.z - to.z) > 1.5; time += 0.05) {
        view.yaw = Math.atan2(body.position.x - to.x, body.position.z - to.z);
        view.pitch = (from.y - body.position.y) * 0.2;
        game.simulate(0.05, "KeyW");
      }

      return body.mode === "flying" && Math.hypot(body.position.x - to.x, body.position.z - to.z) <= 1.5;
    });

    expect(crossed.length === 4, `${crossed.length} of 4 flights`);

    // On foot as well: the floor continues the street on both sides.
    const walked = passageWays().map(({ from, to }) => {
      const ground = heightAt(from.x, from.z);
      const yaw = Math.atan2(from.x - to.x, from.z - to.z);
      body.place(new Vector3(from.x, ground + 0.12, from.z), yaw);
      const steps: number[] = [];

      for (let share = 0; share <= 1; share += 0.02) {
        const hit = world.collider.raycast(
          new Vector3(from.x + (to.x - from.x) * share, ground + 1.5, from.z + (to.z - from.z) * share),
          new Vector3(0, -1, 0),
          4,
        );

        expect(hit?.kind === "ground", `${hit?.kind} at ${share.toFixed(2)}`);
        steps.push(hit!.point.y);
      }

      return Math.max(...steps.slice(1).map((height, i) => Math.abs(height - steps[i])));
    });

    expect(Math.max(...walked) < 0.12, `a step of ${Math.max(...walked).toFixed(2)} m`);

    return `4 of 4 flights, highest step ${(Math.max(...walked) * 100).toFixed(0)} cm`;
  },

  "5e no car stands on the fountain of Szczepański Square"(layout) {
    const near = layout.cars.filter(({ x, z }) => Math.hypot(x + 151.6, z + 258.6) < 9);
    expect(near.length === 0, `${near.length} cars`);
    expect(land(-151.6 + 3.8, 3, -258.6) && world.collider.groundBelow(body.position)?.kind === "prop", body.mode);

    return "landed in the basin";
  },

  "6 people walk on the paving only"() {
    start(75, 40, 25);
    game.simulate(0.1);
    const people = [...life.crowd.people];
    const before = people.map(({ x, z }) => ({ x, z }));
    game.simulate(5);
    const moved = people.filter(({ x, z }, i) => Math.hypot(x - before[i].x, z - before[i].z) > 0.5).length;

    const lost = people.filter(({ x, y, z }) => {
      const hit = world.collider.raycast(new Vector3(x, y + 1.9, z), new Vector3(0, -1, 0), 4);

      return !hit || Math.abs(hit.point.y - y) > 0.4;
    });

    expect(people.length === game.settings.level.people, `${people.length} people`);
    expect(moved > people.length * 0.3 && lost.length <= people.length * 0.03, `${moved} moved, ${lost.length} lost`);

    return `${people.length} people, ${moved} moved, ${lost.length} not on the ground`;
  },

  "6 eating gives strength and droppings"() {
    const meal = wholePretzel();
    start(meal.x, meal.y + 1, meal.z);
    body.place(new Vector3(meal.x + 0.1, meal.y + 0.125, meal.z), 0, "grounded");
    const { energy, droppings } = life.stamina;
    game.simulate(2);
    const gained = life.stamina.droppings - droppings;
    expect(gained >= 2 && life.stamina.energy > energy, `${gained} droppings, energy ${life.stamina.energy}`);

    return `+${gained} droppings, energy ${energy.toFixed(2)} → ${life.stamina.energy.toFixed(2)}, ${life.score.points} points`;
  },

  "6 a hit gives points and scares the person"() {
    start(75, 30, 25);
    game.simulate(0.1);

    // Some walk away just in time, so a few attempts are needed.
    for (let attempt = 0; attempt < 12; attempt++) {
      const person = life.crowd.people.find(
        ({ x, y, z, mood, size, isDirty }) => mood === "standing" && size > 0.8 && !isDirty && heightAt(x, z) < y + 0.5,
      );

      if (!person) {
        game.simulate(1);

        continue;
      }

      life.stamina.eat();
      body.place(new Vector3(person.x, person.y + 3.5, person.z), 0);
      game.simulate(0.05, "KeyQ");
      game.simulate(0.7);

      if (person.isDirty) {
        expect(life.score.points >= 100, `${life.score.points} points`);

        return `${life.score.points} points at attempt ${attempt + 1}, the person is ${person.mood}`;
      }
    }

    throw new Error("nobody was hit");
  },

  "6 startled people drop their pretzels"() {
    const results: string[] = [];

    for (const way of ["dropping", "flying", "walking"]) {
      let isLost = false;

      for (let attempt = 0; attempt < 20 && !isLost; attempt++) {
        start(75, 40, 25);
        game.simulate(0.1);

        const person = life.crowd.people.find(
          ({ kind, x, y, z, mood }) => kind === "snacker" && mood === "standing" && heightAt(x, z) < y + 0.5,
        );

        if (!person) {
          game.simulate(1);

          continue;
        }

        // Their number says nothing, because a pretzel may take the place of old crumbs.
        const before = new Set(life.meals!.items);
        const { x, y, z } = person;

        if (way === "dropping") {
          body.place(new Vector3(x, y + 3.5, z), 0);
          game.simulate(0.05, "KeyQ");
          game.simulate(0.7);
        } else {
          // From the south, straight into the back or the belly.
          const flying = way === "flying";
          body.place(new Vector3(x, y + (flying ? 1.2 : 0.125), z + (flying ? 3 : 0.7)), 0, flying ? "flying" : "grounded");
          body.velocity.set(0, 0, flying ? -9 : 0);
          view.yaw = 0;
          view.pitch = 0;

          for (let i = 0; i < 80 && person.kind === "snacker"; i++) {
            game.simulate(1 / 60, "KeyW");
          }
        }

        isLost = person.kind === "robbed" && life.meals!.items.some((meal) => meal.kind === "pretzel" && !meal.source && !before.has(meal));
      }

      expect(isLost, `nobody lost a pretzel by ${way}`);
      const pretzel = life.meals!.items.findLast(({ kind, source }) => kind === "pretzel" && !source)!;
      body.place(new Vector3(pretzel.x + 0.1, pretzel.y + 0.125, pretzel.z), 0, "grounded");
      const { points } = life.score;
      game.simulate(1.6);
      expect(life.score.points > points, `could not eat it after ${way}`);
      results.push(way);
    }

    return `${results.join(", ")}: lost and eaten`;
  },

  "6 a child runs up, catches the pigeon and has to let go"() {
    const { chase, score } = life;
    // Asked again and again, because simulating changes it.
    const isHeld = () => body.mode === "held";
    start(75, 40, 25);
    game.simulate(0.1);
    score.hit("person", 0);

    // Waits on open paving until a child comes by.
    for (let place = 0; place < 40 && !isHeld(); place++) {
      const child = life.crowd.people.find(({ size, x, y, z }) => size < 0.8 && heightAt(x, z) < y + 0.3);

      if (!child) {
        game.simulate(1);

        continue;
      }

      body.place(new Vector3(child.x + 3, child.y + 0.125, child.z), 0, "grounded");

      for (let i = 0; i < 100 && !isHeld(); i++) {
        game.simulate(0.1);
      }
    }

    expect(isHeld(), `${chase.state}, ${body.mode}`);
    expect(score.combo === 0, `combo ${score.combo}`);
    let taps = 0;

    for (; taps < 20 && isHeld(); taps++) {
      game.simulate(0.05, "Space");
      game.simulate(0.05);
    }

    expect(body.mode === "flying" && body.velocity.y > 1, `${body.mode}, ${body.velocity.y.toFixed(1)} m/s upwards`);

    return `caught, free after ${taps} taps`;
  },

  "6 the trumpeter plays, is hit by a dropping and by the pigeon"() {
    const { score } = life;
    const bugler = life.bugler!;
    const results: string[] = [];

    for (const way of ["dropping", "pigeon"]) {
      start(75, 40, 25);

      for (let i = 0; i < 60 && bugler.act !== "playing"; i++) {
        game.simulate(1);
        body.place(new Vector3(75, 40, 25), 0);
      }

      expect(bugler.act === "playing", `${bugler.act} after a minute`);
      const before = score.points;

      if (way === "dropping") {
        body.place(new Vector3(bugler.x, bugler.y + 4.5, bugler.z), 0);
        game.simulate(0.05, "KeyQ");
        game.simulate(0.8);
      } else {
        // From the square, straight ahead.
        body.place(new Vector3(bugler.x - 12, bugler.y + 1.3, bugler.z), -Math.PI / 2);
        body.velocity.set(12, 0, 0);
        view.yaw = -Math.PI / 2;
        view.pitch = 0;
        game.simulate(1.4, "KeyW");
      }

      expect(bugler.playedFor === null && score.points >= before + 1000, `${way}: ${bugler.act}, ${score.points - before} points`);
      results.push(`${way} ${score.points - before}`);
    }

    return `${results.join(", ")} points`;
  },

  "6 carriages drive around the square, past everything and with the pigeon on top"() {
    game.simulate(0.1);
    const { route, length, items } = life.carriages!;

    // Nothing but paving on the whole way, as wide as a carriage.
    for (let way = 0; way < length; way++) {
      const at = route.getPointAt(way / length);
      const { x, z } = route.getTangentAt(way / length);

      for (const side of [-1.1, 0, 1.1]) {
        const hit = world.collider.raycast(new Vector3(at.x - z * side, 60, at.z + x * side), new Vector3(0, -1, 0), 100);
        expect(hit?.kind === "ground" || hit?.kind === "carriage", `${hit?.kind} on the way at ${at.x.toFixed(0)}, ${at.z.toFixed(0)}`);
      }
    }

    const [carriage] = items;
    // Close above the guests, because the carriage does not wait.
    start(carriage.body.x, carriage.body.y + 2.3, carriage.body.z);

    for (let i = 0; i < 40 && body.mode === "flying"; i++) {
      game.simulate(0.05, "KeyS");
    }

    expect(body.mode === "grounded" && body.position.y > carriage.body.y + 0.8, `${body.mode}, ${(body.position.y - carriage.body.y).toFixed(1)} m`);
    const from = body.position.clone();
    game.simulate(15);
    const ridden = body.position.distanceTo(from);
    const apart = Math.hypot(body.position.x - carriage.body.x, body.position.z - carriage.body.z);
    expect(body.mode === "grounded" && ridden > 8 && apart < 2.5, `${body.mode}, rode ${ridden.toFixed(1)} m, ${apart.toFixed(1)} m apart`);

    return `free way of ${length.toFixed(0)} m, rode along for ${ridden.toFixed(0)} m`;
  },

  "6 every obstacle course can be flown in time, and no ring is hidden"() {
    game.simulate(0.1);
    const results: string[] = [];

    for (const course of life.courses!.items) {
      const [first] = course.rings;

      for (const [i, { position }] of course.rings.slice(1).entries()) {
        const from = course.rings[i].position;
        const way = position.clone().sub(from);
        const hit = world.collider.raycast(from, way.clone().normalize(), way.length());
        expect(hit === null, `something stands between rings ${i + 1} and ${i + 2}`);
      }

      const { x, y, z } = first.position.clone().addScaledVector(first.direction, -25);
      start(x, y, z, Math.atan2(-first.direction.x, -first.direction.z), 11);
      const before = life.score.points;
      let left = 0;

      for (let i = 0; i < 60 * 60 && (course.isRunning || i < 60 * 6); i++) {
        const target = course.next?.position;

        if (!target) {
          break;
        }

        const way = target.clone().sub(body.position);
        view.yaw = Math.atan2(-way.x, -way.z);
        view.pitch = Math.atan2(way.y, Math.hypot(way.x, way.z)) + 0.05;
        left = course.isRunning ? course.timeLeft : left;
        game.simulate(1 / 60, "KeyW");
      }

      const points = life.score.points - before;
      expect(points > 1000, `${points} points, ${course.passed} of ${course.rings.length} rings, ${course.time} s`);
      results.push(`${course.rings.length} rings in ${(course.time - left).toFixed(0)} of ${course.time} s`);
    }

    return results.join(", ");
  },

  "6 a very short tap drops something, too"() {
    start(75, 20, 25);
    const { droppings } = life.stamina;
    input.press("KeyQ");
    input.release("KeyQ");
    game.simulate(0.1);
    expect(life.stamina.droppings === droppings - 1, `${droppings} → ${life.stamina.droppings}`);

    return "dropped";
  },

  "6 the flock takes off when the pigeon rushes in"() {
    start(75, 40, 25);
    const west = new Vector3(-1, 0, 0);

    /** A group on the ground with nothing between it and the pigeon. */
    const find = () =>
      life.flock.companies.find(({ birds }) => {
        const { x, y, z } = birds[0].position;

        return birds.every(({ isFlying }) => !isFlying) && [0.3, 1, 1.7].every((up) => !world.collider.raycast(new Vector3(x + 5.5, y + up, z), west, 5.5));
      });

    for (let i = 0; i < 60 && !find(); i++) {
      game.simulate(1);
      body.place(new Vector3(75, 40, 25), 0);
    }

    const company = find();
    expect(company !== undefined, "no group on open ground");
    const { x, y, z } = company!.birds[0].position;
    // Without a new start, after which the birds would be somewhere else.
    body.place(new Vector3(x + 5, y + 1.6, z), Math.PI / 2);
    body.velocity.set(-12, 0, 0);
    view.yaw = Math.PI / 2;
    view.pitch = -0.1;
    game.simulate(1, "KeyW");
    const flying = company!.birds.filter(({ isFlying }) => isFlying).length;
    expect(flying === company!.birds.length, `${flying} fly`);

    return `${flying} of ${company!.birds.length}`;
  },

  "6h children throw snowballs in winter, and a hit makes the pigeon fall"() {
    const { settings } = game;
    const wasWinter = settings.get("christmas");

    /** Hovers in front of one child after the other; returns how many balls flew and how far the pigeon fell. */
    const hover = (isWinter: boolean) => {
      settings.set("christmas", isWinter);
      start(75, 5, 25);
      game.simulate(0.1);
      let thrown = 0;
      let drop = 0;

      for (let step = 0; step < 60 * 40 && drop === 0; step++) {
        const before = life.snowballs.balls.length;
        const children = life.crowd.people.filter(({ size }) => size < CHILD_SIZE);
        const child = children[Math.floor(step / 240) % children.length];

        if (!body.isLimp) {
          body.velocity.set(0, 0, 0);
          body.position.set(child.x - Math.sin(child.yaw) * 5, child.y + 4, child.z - Math.cos(child.yaw) * 5);
        }

        game.simulate(1 / 60);
        thrown += Number(life.snowballs.balls.length > before);

        if (body.isLimp) {
          const from = body.position.y;
          game.simulate(0.7, "KeyW");
          drop = from - body.position.y;
        }
      }

      return { thrown, drop };
    };

    const winter = hover(true);
    const day = hover(false);
    settings.set("christmas", wasWinter);
    expect(winter.thrown > 0 && winter.drop > 1.2, `${winter.thrown} thrown, fell ${winter.drop.toFixed(1)} m`);
    expect(day.thrown === 0 && day.drop === 0, `${day.thrown} thrown by day`);

    return `hit by ball ${winter.thrown}, fell ${winter.drop.toFixed(1)} m; none by day`;
  },

  "6g the Christmas market is there in winter only"() {
    const { settings } = game;
    const chosen = settings.get("christmas");
    const market = world.furniture.market!;
    const [stall] = market.stalls;

    try {
      settings.set("christmas", true);
      expect(land(stall.x, stall.y + 5, stall.z) && body.position.y > stall.y + 2, `${body.mode} on a stall at ${body.position.y.toFixed(1)} m`);
      start(market.tree.x, market.tree.y + 19, market.tree.z);
      const { points } = life.score;
      game.simulate(0.05, "KeyQ");
      game.simulate(1.2);
      const won = life.score.points - points;
      expect(won >= 120, `${won} points for the tree`);
      settings.set("christmas", false);
      expect(!market.group.visible && heightAt(stall.x, stall.z) < stall.y + 0.3, "the stall is still there by day");

      return `${market.stalls.length} stalls, landed on one, ${won} points for the tree, gone by day`;
    } finally {
      settings.set("christmas", chosen);
    }
  },

  "6m the Christmas tree loses its baubles to a pigeon that flies into it"() {
    const { settings } = game;
    const chosen = settings.get("christmas");
    const { tree } = world.furniture.market!;
    const { items } = life.baubles!;
    const count = (wanted: string) => items.filter(({ state }) => state === wanted).length;

    /** Flies into the tree at a height, without starting a new round. */
    const ram = (angle: number, height: number) => {
      const [x, z] = [Math.cos(angle), Math.sin(angle)];
      body.place(new Vector3(tree.x + x * 7, tree.y + height, tree.z + z * 7), Math.atan2(x, z));
      body.velocity.set(-x * 13, 0, -z * 13);
      view.yaw = body.yaw;
      view.pitch = 0;
      game.simulate(1, "KeyW");
    };

    try {
      settings.set("christmas", false);
      start(tree.x + 30, 20, tree.z);
      ram(0, 6);
      expect(count("hanging") === items.length && life.score.points === 0, "something fell by day");

      settings.set("christmas", true);
      start(tree.x + 30, 20, tree.z);
      game.simulate(3);
      expect(count("hanging") === items.length, "one fell by itself");
      ram(0, 6);
      const first = items.length - count("hanging");
      expect(first >= 4, `only ${first} fell`);
      let flights = 1;

      for (; flights < 80 && count("hanging") > 0; flights++) {
        ram(flights * 2.4, [2, 4, 6, 8, 10, 12, 13.5][flights % 7]);
      }

      game.simulate(5);
      expect(count("broken") === items.length, `${count("hanging")} hang, ${count("falling")} fall`);
      const won = life.score.points;
      expect(won >= items.length * BAUBLES.each + BAUBLES.all, `${won} points`);
      game.restart();
      expect(count("hanging") === items.length, "not back in the next round");

      return `${first} fell at once, all ${items.length} after ${flights} flights, ${won} points, back in the next round`;
    } finally {
      settings.set("christmas", chosen);
    }
  },

  "6n nothing stands in the way of the race"() {
    game.simulate(0.1);
    const race = life.race!;
    const { collider } = world;
    const places = [race.seat.position.clone().add(new Vector3(0, 1, 0)), ...race.rings.map(({ position }) => position)];

    // From ring to ring as the crow flies, for a bird that is not in the very middle.
    for (const [i, to] of places.slice(1).entries()) {
      const way = to.clone().sub(places[i]);
      const length = way.length();
      const side = new Vector3(-way.z, 0, way.x).normalize();

      for (const across of [-0.6, 0, 0.6]) {
        for (let along = 0; along < length; along += 0.4) {
          const at = places[i].clone().addScaledVector(way, along / length).addScaledVector(side, across);
          expect(!collider.sphereContact(at, 0.4), `something stands before ring ${i + 1}, at ${at.toArray().map((value) => value.toFixed(1)).join(" ")}`);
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

  "6n the race begins on the stage and can be won"() {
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
        view.yaw = Math.atan2(-way.x, -way.z);
        view.pitch = Math.atan2(way.y, Math.hypot(way.x, way.z)) + 0.04;
        game.simulate(1 / 60, body.mode === "grounded" ? "Space" : "KeyW");
        worst = race.isRunning && race.time > 5 ? Math.max(worst, race.place) : worst;
      }

      const points = life.score.points - before;
      expect(race.passed === race.rings.length, `${race.passed} of ${race.rings.length} rings after ${race.time.toFixed(0)} s`);
      expect(points >= RACE_PLACES[0], `${points} points`);
      expect(game.records.race === race.time, "the time was not kept");
      const { time } = race;
      game.simulate(45);
      expect(race.rivals.every(({ isHome }) => isHome) && race.rivals.every(isOnIt), "not all rivals came back");

      return `won in ${time.toFixed(1)} s for ${points} points, place ${worst} at worst`;
    });
  },

  "6j the skateboard gets into the fountain, out of it and onto a bench"(layout) {
    const { settings } = game;
    const wasWinter = settings.get("christmas");
    settings.set("christmas", false);

    try {
      start(-143, 3, -262);
      game.simulate(0.1);
      const board = life.skateboard!;
      body.place(board.position.clone().setY(board.position.y + 0.12), 0, "grounded");
      game.simulate(0.05);
      expect(body.mode === "riding", `${body.mode} on the board`);
      const { points } = life.score;

      /** Rides towards a place until something is true. */
      const ride = (x: number, z: number, isThere: () => boolean, seconds = 12) => {
        for (let time = 0; time < seconds && !isThere(); time += 1 / 60) {
          view.yaw = Math.atan2(board.position.x - x, board.position.z - z);
          game.simulate(1 / 60, "KeyW");
        }

        expect(isThere(), `stuck at ${board.position.x.toFixed(1)}, ${board.position.z.toFixed(1)} on the way to ${x}, ${z}, ${body.mode}`);
      };

      const fromMiddle = () => Math.hypot(board.position.x - BASIN_PLACE.x, board.position.z - BASIN_PLACE.z);
      const isAt = (x: number, z: number, near = 0.8) => () => Math.hypot(board.position.x - x, board.position.z - z) < near;
      const isRolling = () => !board.isAirborne;
      const { y } = board.position;

      ride(-140, -257.5, isAt(-140, -257.5));
      ride(-151, -256.8, () => fromMiddle() < 5.3);
      game.simulate(1 / 60, "KeyW", "Space");
      ride(-160, -257.6, isRolling);
      const depth = board.position.y - y;
      expect(fromMiddle() < BASIN_PLACE.radius && depth > 0.2, `${fromMiddle().toFixed(1)} m from the middle, ${depth.toFixed(2)} m high`);
      ride(-164, -258.4, () => board.position.x < BASIN_PLACE.x - 2.4);
      game.simulate(1 / 60, "KeyW", "Space");
      ride(-164, -258.4, isRolling);
      expect(fromMiddle() > 4.4 && body.mode === "riding", `${fromMiddle().toFixed(1)} m from the middle after the second jump`);

      const [bench] = layout.benches.filter(({ x, z }) => Math.hypot(x + 157.9, z + 239.4) < 0.5);
      let height = 0;
      // A tree stands on the straight way from the fountain to the bench.
      ride(-160, -249, isAt(-160, -249, 1.2));
      ride(-151.5, -246.5, isAt(-151.5, -246.5, 1.2));

      // Somebody may walk in the way.
      for (let tries = 0; tries < 4 && height < 0.4; tries++) {
        ride(-146, bench.z + 3, isAt(-146, bench.z + 3, 1.2), 20);
        ride(-146, bench.z, isAt(-146, bench.z), 20);
        ride(bench.x - 20, bench.z, () => board.position.x < bench.x + 2.4);
        game.simulate(1 / 60, "KeyW", "Space");
        ride(bench.x - 20, bench.z, isRolling);
        height = board.position.y - bench.y;
      }

      expect(height > 0.4 && height < 0.55, `${height.toFixed(2)} m high beside the bench`);
      const won = life.score.points - points;

      game.simulate(1 / 60, "Space");
      game.simulate(0.1);
      game.simulate(1 / 60, "Space");
      expect((body.mode as string) === "flying", body.mode);
      settings.set("christmas", true);
      game.simulate(0.1);
      game.render(1, 1 / 60);
      expect(!board.group.visible, "there in winter");

      return `in and out of the fountain, onto a bench, ${won} points, flew away; not there in winter`;
    } finally {
      settings.set("christmas", wasWinter);
    }
  },

  "6k benches in a row, a kickflip and a ride below a carriage"(layout) {
    const { settings } = game;
    const wasWinter = settings.get("christmas");
    settings.set("christmas", false);

    try {
      start(48, 6, 14);
      game.simulate(0.1);
      const board = life.skateboard!;

      /** Puts the pigeon onto the board at a place on the square, looking at another one. */
      const mount = (x: number, z: number, toX: number, toZ: number, speed: number) => {
        board.reset();
        board.position.set(x, heightAt(x, z), z);
        board.yaw = Math.atan2(x - toX, z - toZ);
        body.place(board.position.clone().setY(board.position.y + 0.12), board.yaw, "grounded");
        view.yaw = board.yaw;
        game.simulate(0.05);
        board.speed = speed;
        expect(body.mode === "riding", `${body.mode} at ${x}, ${z}`);
      };

      // Along the arc of benches in front of Mickiewicz, jumping as soon as the wheels touch one.
      const arc = [[53.8, 9.8], [52.9, 8], [52, 6.3], [50.3, 4.6], [48.7, 3.3], [46.8, 2.5], [44.8, 1.8], [41.5, 1.2]];
      mount(56, 13.8, 52.9, 8, 5);
      let longest = 0;

      for (let time = 0, next = 1; time < 4 && next < arc.length; time += 1 / 60) {
        const [x, z] = arc[next];
        view.yaw = Math.atan2(board.position.x - x, board.position.z - z);
        next += Number(Math.hypot(board.position.x - x, board.position.z - z) < 1.1);
        const isNear = Math.hypot(board.position.x - 52.9, board.position.z - 8) < 2.4 || board.position.y > heightAt(56, 13.8) + 0.3;
        game.simulate(1 / 60, "KeyW", ...(isNear && !board.isAirborne ? ["Space"] : []));
        longest = Math.max(longest, life.score.combo);
      }

      const { points } = life.score;
      expect(longest >= 3, `only ${longest} in a row, ${points} points`);

      // Down from one of the benches beside the Cloth Hall, across its narrow side.
      const [bench] = layout.benches.filter(({ x, z }) => Math.hypot(x + 59.6, z - 30.6) < 0.5);
      const [dx, dz] = [Math.cos(bench.yaw), -Math.sin(bench.yaw)];
      mount(bench.x - dx * 0.5, bench.z - dz * 0.5, bench.x + dx * 9, bench.z + dz * 9, 4.5);
      board.position.y = bench.y + 0.47;
      game.simulate(1 / 60, "KeyW", "Space");
      let turned = 0;

      for (let i = 0; i < 90; i++) {
        game.simulate(1 / 60, "KeyW");
        turned = Math.max(turned, board.turned);
      }

      expect(turned > 0.98, `turned over by ${turned.toFixed(2)}`);

      // Waits beside the way of a carriage until the gap between its wheels gets there.
      const [carriage] = life.carriages!.items;
      let passed = 0;

      for (let tries = 0; tries < 25 && passed === 0; tries++) {
        game.simulate(0.4);
        const { x, z, yaw } = carriage.body;
        const [ax, az] = [-Math.sin(yaw), -Math.cos(yaw)];
        const lead = carriage.speed * 0.62;
        // The gap is a little in front of the middle.
        const [gx, gz] = [x + ax * (lead + 0.2), z + az * (lead + 0.2)];
        const [sx, sz] = [-az, ax];
        const before = life.score.points;
        mount(gx + sx * 3.8, gz + sz * 3.8, gx, gz, 6.1);

        for (let i = 0; i < 80; i++) {
          game.simulate(1 / 60, "KeyW");
        }

        passed = life.score.points - before;
        passed = passed >= 500 ? passed : 0;
      }

      expect(passed >= 500, "never got below a carriage");

      return `${longest} in a row for ${points} points, a kickflip, ${passed} points below a carriage`;
    } finally {
      settings.set("christmas", wasWinter);
    }
  },

  "6l Lajkonik dances across the square and can be hit once"() {
    start(75, 30, 25);
    game.simulate(0.1);
    const procession = life.procession!;
    const { leader } = procession;
    procession.timer = 0;
    const blocked: string[] = [];
    let seconds = 0;
    let won = 0;

    for (; seconds < 170 && (seconds < 1 || procession.isOut); seconds += 0.25) {
      // Out of everybody's way, until it is time to aim.
      const isAiming = won === 0 && seconds > 20 && leader.scale === 1;
      body.place(new Vector3(leader.x, leader.y + (isAiming ? 6 : 40), leader.z), 0);

      if (isAiming) {
        const { points } = life.score;
        body.position.y = leader.y + 3.4;
        // As fast as he is, because droppings keep the speed of the pigeon.
        body.velocity.set(-Math.sin(leader.yaw) * 2.8, 0, -Math.cos(leader.yaw) * 2.8);
        game.simulate(1 / 60, "KeyQ");

        for (let i = 0; i < 40 && leader.isTarget; i++) {
          body.place(new Vector3(leader.x, leader.y + 40, leader.z), 0);
          game.simulate(1 / 60);
        }

        won = leader.isTarget ? 0 : life.score.points - points;
      }

      game.simulate(0.25);

      for (const { x, y, z } of procession.isOut ? [leader, ...procession.marchers] : []) {
        // Splinters of the scan are thinner than the distance between these places.
        const found = [-0.15, 0, 0.15].map((aside) => world.collider.raycast(new Vector3(x + aside, y + 2.7, z + aside), new Vector3(0, -1, 0), 5)?.kind);

        if (found.every((kind) => kind !== "ground" && kind !== "carriage")) {
          blocked.push(`${found[1]} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
        }
      }
    }

    expect(!procession.isOut && seconds > 70, `took ${seconds} s`);
    expect(won >= 1000, `${won} points`);
    expect(blocked.length === 0, `${blocked.length} times in something: ${[...new Set(blocked)].slice(0, 5).join("; ")}`);

    return `${seconds.toFixed(0)} s on a free way, ${won} points`;
  },

  async "6i the photo mode stops the world and develops pictures"() {
    start(75, 20, 25, 1.25, 9);
    game.simulate(0.3);
    const before = body.position.clone();
    const people = life.crowd.people.map(({ x, z }) => x + z);
    game.simulate(1 / 60, "KeyF");
    expect(game.mode === "photo", game.mode);

    // Around the pigeon and closer.
    input.look(300, -60);

    for (let i = 0; i < 30; i++) {
      game.step(1 / 60);
      game.render(1, 1 / 60);
    }

    const { position } = game.camera;
    expect(body.position.equals(before) && life.crowd.people.every(({ x, z }, i) => x + z === people[i]), "the world went on");
    expect(position.distanceTo(before) > 0.4 && position.distanceTo(before) < 4, `camera ${position.distanceTo(before).toFixed(1)} m away`);

    const [postcard, original, ...filters] = document.querySelectorAll<HTMLButtonElement>(".photo-looks button");
    filters.at(-1)!.click();
    postcard.click();
    const picture = game.developPhoto();
    const context = picture.getContext("2d")!;
    const [r, g, b] = context.getImageData(picture.width / 2, picture.height / 3, 1, 1).data;
    const [corner] = context.getImageData(4, 4, 1, 1).data;
    original.click();
    postcard.click();
    game.simulate(1 / 60, "KeyF");
    expect(Math.max(r, g, b) - Math.min(r, g, b) < 6 && r > 0, `grey is ${r}, ${g}, ${b}`);
    expect(corner > 240, `border is ${corner}`);
    expect((game.mode as string) === "playing", game.mode);

    return `${picture.width} × ${picture.height} pixels, grey with a border, and back`;
  },

  async "7 a finger flies, turns, walks and takes off"() {
    start(75, 30, 25, 0, 10);
    const { yaw } = view;
    touch("touchstart", 150, 200);
    run(0.3);
    expect(pigeon.isFlapping, "holding does not flap");

    for (let i = 1; i <= 8; i++) {
      touch("touchmove", 150 + i * 8, 200);
      run(1 / 60);
    }

    const swiped = view.yaw - yaw;
    run(0.5);
    const rested = view.yaw - yaw - swiped;
    touch("touchend", 214, 200);
    expect(swiped < -0.2 && rested < -0.2, `swipe ${swiped}, rest ${rested}`);

    expect(land(75, 6, 25), "did not land");
    const from = body.position.clone();
    touch("touchstart", 150, 200);
    run(0.7);
    // Only real time tells a held finger from a tap.
    await wait(300);
    touch("touchend", 150, 200);
    run(0.1);
    const walked = body.position.distanceTo(from);
    expect(walked > 0.3 && body.mode === "grounded", `walked ${walked}, ${body.mode}`);
    touch("touchstart", 150, 200);
    touch("touchend", 150, 200);
    run(0.1);
    expect((body.mode as string) === "flying", "a tap does not take off");

    return `swipe ${swiped.toFixed(2)} rad, resting ${rested.toFixed(2)} rad, walked ${walked.toFixed(1)} m, took off`;
  },

  "7 buttons for fingers land, drop and pause"() {
    const press = (name: string, seconds: number) => {
      const node = document.querySelector<HTMLElement>(`.touch-buttons .${name}`)!;
      expect(node.offsetParent !== null, `no button ${name}`);
      node.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      run(seconds);
      node.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true }));
      run(1 / 60);
    };

    const meal = wholePretzel();
    start(meal.x, meal.y + 2, meal.z);
    run(1 / 60);
    const { droppings } = life.stamina;
    press("drop", 0.05);
    expect(life.stamina.droppings === droppings - 1, "nothing dropped");
    start(meal.x, meal.y + 2, meal.z);

    for (let i = 0; i < 6 && body.mode === "flying"; i++) {
      press("brake", 0.4);
    }

    expect(body.mode === "grounded", "did not land");
    press("pause", 0.05);
    expect(!game.playing, "not paused");
    game.resume();

    return "dropped, landed, paused";
  },

  "7 a round ends with a result and a record"() {
    return withoutRecord(() => {
      game.play("timed");
      life.score.hit("person", 10);
      game.simulate(ROUND_TIME - 1);
      expect(game.playing, "ended too early");
      game.simulate(1.1);
      const text = document.querySelector(".menu")!.textContent!;
      const { points } = game.records;
      expect(game.mode === "finished" && text.includes("Koniec rundy") && text.includes("Nowy rekord"), `${game.mode}: ${text.slice(0, 60)}`);
      expect(points >= 120, `record ${points}`);

      return `${points} points after ${ROUND_TIME} s`;
    });
  },

  "7 a round that the player ends early counts, too"() {
    const menu = document.querySelector(".menu")!;

    const click = (label: string) => {
      const node = [...menu.querySelectorAll<HTMLButtonElement>(".menu-actions button")].find(({ textContent }) => textContent === label);
      expect(node !== undefined, `no button "${label}" in ${menu.textContent!.slice(0, 80)}`);
      node!.click();
    };

    const fly = (kind: "timed" | "free", points: number) => {
      game.play(kind);
      game.simulate(3);
      life.score.points = points;
      game.pause();
    };

    return withoutRecord(() => {
      fly("timed", 700);
      click("Zakończ");
      expect(game.mode === "finished" && /Koniec rundy!700 pkt.*Nowy rekord/.test(menu.textContent!), `${game.mode}: ${menu.textContent!.slice(0, 80)}`);
      expect(game.records.points === 700, `record ${game.records.points} after the end`);
      click("Menu główne");
      expect(game.mode === "menu" && menu.textContent!.includes("Rekord rundy: 700 pkt"), menu.textContent!.slice(0, 80));

      fly("timed", 800);
      click("Od nowa");
      expect(game.playing && game.records.points === 800 && life.score.points === 0, `record ${game.records.points} after a new start`);

      fly("free", 900);
      click("Zakończ");
      expect(game.mode === "menu" && game.records.points === 800, `${game.mode}, record ${game.records.points} after an endless flight`);

      return "ended early and started anew: both count; an endless flight does not";
    });
  },

  "9h Sopot opens after enough points in a timed round"() {
    const menu = document.querySelector(".menu")!;
    const sopot = () => [...menu.querySelectorAll<HTMLButtonElement>(".seasons button")].find(({ textContent }) => textContent!.includes("Sopot"))!;

    const fly = (kind: "timed" | "free", points: number, seconds = ROUND_TIME + 0.1) => {
      game.play(kind);
      life.score.points = points;
      game.simulate(seconds);

      if (game.playing) {
        game.end();
      }

      const text = menu.textContent!;
      game.quit();

      return text;
    };

    return withoutRecord(() => {
      game.quit();
      expect(sopot().disabled && menu.textContent!.includes("Zdobądź 3000 pkt"), "not closed at the start");
      fly("free", 9000);
      expect(sopot().disabled, "opened by an endless flight");
      const short = fly("timed", 2000);
      expect(/Sopot: zabrakło \d+ pkt/.test(short) && sopot().disabled, `after a short round: ${short.slice(0, 120)}`);
      const enough = fly("timed", 3000, 5);
      expect(enough.includes("Nowa mapa odblokowana: Sopot") && !sopot().disabled, `after a good round: ${enough.slice(0, 120)}`);

      return "closed, still closed after 2000 points and an endless flight, open after 3000 in a round that ended early";
    });
  },

  "7 the keys belong to the game after a click in the menu"() {
    game.quit();
    const node = document.querySelector<HTMLButtonElement>(".menu button.primary")!;
    node.focus();
    node.click();
    expect(game.playing && !(document.activeElement instanceof HTMLButtonElement), "the button kept the focus");
    const { droppings } = life.stamina;
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { code: "KeyQ", bubbles: true }));
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keyup", { code: "KeyQ", bubbles: true }));
    game.simulate(0.1);
    expect(life.stamina.droppings === droppings - 1, "the key did nothing");

    return "Q works right after the click";
  },

  "7 the graphics card understands every program"() {
    const { settings, renderer } = game;
    const chosen = settings.get("christmas");

    for (const isChristmas of [true, false]) {
      settings.set("christmas", isChristmas);
      start(75, 40, 25);

      // Until everything that comes and goes has been drawn, too.
      for (let i = 0; i < 60 && life.bugler!.act !== "playing"; i++) {
        game.simulate(1);
        body.place(new Vector3(75, 40, 25), 0);
      }

      game.render(1, 1 / 60);
    }

    settings.set("christmas", chosen);
    const programs = renderer.info.programs as unknown as { name: string; cacheKey: string; diagnostics?: { runnable: boolean } }[];
    const broken = programs.filter(({ diagnostics }) => diagnostics && !diagnostics.runnable);
    expect(broken.length === 0, broken.map(({ cacheKey }) => cacheKey.slice(0, 40)).join(", "));

    return `${programs.length} programs`;
  },

  "7 the paused world stands still"() {
    game.simulate(1);
    game.pause();
    const [person] = life.crowd.people;
    const before = [body.position.y, person.x, person.stride, life.score.timeLeft].join();
    game.simulate(2, "KeyW");
    const after = [body.position.y, person.x, person.stride, life.score.timeLeft].join();
    game.resume();
    expect(before === after, `${before} → ${after}`);

    return "nothing moved";
  },
};

export async function check(only = ""): Promise<Result[]> {
  const layout = await world.furniture.layout;
  const results: Result[] = [];
  // Otherwise the game would capture the mouse, and pause as soon as the browser takes it back.
  input.usesTouch = true;
  game.play();

  for (const [name, run] of Object.entries(world.plan.id === "sopot-molo" ? SOPOT_CHECKS : CHECKS)) {
    if (!name.includes(only)) {
      continue;
    }

    try {
      game.play();
      results.push({ name, ok: true, detail: await run(layout) });
    } catch (error) {
      results.push({ name, ok: false, detail: (error as Error).message });
    }

    input.releaseAll();
  }

  input.usesTouch = matchMedia("(pointer: coarse)").matches;
  game.quit();

  return results;
}

/** Flies laps around the square and over Stolarska at roof height, with frame times of what the player would see. */
export async function measure(seconds = 40): Promise<Record<string, string>> {
  const times: number[] = [];
  const triangles: number[] = [];
  let textures = 0;
  const begin = performance.now();
  let previous = begin;
  input.usesTouch = true;
  game.play();
  start(0, 25, 100);

  await new Promise<void>((done) => {
    const frame = (now: number) => {
      const time = (now - begin) / 1000;
      const angle = (time / 20) * Math.PI * 2;
      times.push(now - previous);
      previous = now;
      const x = 20 + Math.sin(angle) * 115;
      const z = 20 + Math.cos(angle) * 115;
      body.position.set(x, 14 + Math.sin(angle * 2) * 9, z);
      body.velocity.set(Math.cos(angle) * 14, 0, -Math.sin(angle) * 14);
      body.yaw = angle - Math.PI / 2;
      view.yaw = body.yaw;
      triangles.push(game.renderer.info.render.triangles);
      textures = Math.max(textures, world.tiles.textureBytes + world.streets.textureBytes + (world.square?.textureBytes ?? 0));

      if (time < seconds) {
        requestAnimationFrame(frame);
      } else {
        done();
      }
    };

    requestAnimationFrame(frame);
  });

  input.usesTouch = matchMedia("(pointer: coarse)").matches;
  game.quit();
  const sorted = times.slice(1).sort((a, b) => a - b);
  const at = (share: number) => `${sorted[Math.floor(sorted.length * share)].toFixed(1)} ms`;

  return {
    frames: String(sorted.length),
    median: at(0.5),
    "99%": at(0.99),
    slowest: `${sorted.at(-1)!.toFixed(1)} ms`,
    "over 25 ms": String(sorted.filter((time) => time > 25).length),
    triangles: `${(Math.max(...triangles) / 1e6).toFixed(2)} M`,
    textures: `${(textures / 1e6).toFixed(0)} MB`,
    size: `${game.renderer.domElement.width} x ${game.renderer.domElement.height}`,
  };
}
