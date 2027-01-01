/** Checks of the map of Sopot, run by browser-checks.ts when that map is open. */
import { Vector3 } from "three";
import { Ground } from "../src/life/ground.ts";
import type { PropLayout } from "../src/world/prop-layout.ts";
import { SEASON } from "../src/world/season.ts";
import { expect, game, heightAt, land, run, start } from "./browser-game.ts";
import { courseChecks } from "./course-checks.ts";
import { raceChecks } from "./race-checks.ts";

const { pigeon, view, life, world } = game;
const { body } = pigeon;

/** The game with its waves moving on, which normally happens while drawing. */
function sail(seconds: number, ...keys: string[]): void {
  for (let i = 0; i < seconds * 20; i++) {
    SEASON.time.value += 0.05;
    game.simulate(0.05, ...keys);
  }
}

/** Lets time pass while the gull waits in the air, until something is the case; returns the seconds. */
function hover(x: number, y: number, z: number, longest: number, isDone: () => boolean = () => false): number {
  let time = 0;

  for (; time < longest && !isDone(); time += 0.1) {
    body.place(new Vector3(x, y, z), 0);
    game.simulate(0.1);
  }

  return time;
}

/** Whether the head of somebody is in a building or in a tree. */
function isInWall({ x, y, z, height }: { x: number; y: number; z: number; height: number }): boolean {
  const head = new Vector3(x, y + height - 0.25, z);

  return [0, 1, 2, 3].some((quarter) => {
    const angle = (quarter * Math.PI) / 2;

    return world.collider.raycast(head, new Vector3(Math.cos(angle), 0, Math.sin(angle)), 0.18)?.kind === "city";
  });
}

/** Drops something on somebody from straight above and returns the points. */
function dropOn(person: { x: number; y: number; z: number; height: number; isDirty: boolean }, height = 2.5): number {
  const before = life.score.points;
  const { x, y, z } = person;
  life.stamina.eat();
  body.place(new Vector3(x, y + person.height + height, z), 0);
  body.velocity.set(0, 0, 0);
  game.simulate(1 / 60, "KeyQ");

  for (let i = 0; i < 90 && !person.isDirty; i++) {
    body.place(new Vector3(x + 9, y + 9, z), 0);
    game.simulate(1 / 60);
  }

  return life.score.points - before;
}

export const SOPOT_CHECKS: Record<string, (layout: PropLayout) => string | Promise<string>> = {
  "2 all tiles are shown"() {
    const { levels } = world.tiles;
    expect(levels.length > 40 && levels.every((level) => level >= 0), `levels ${levels.join("")}`);

    return `${levels.length} tiles, levels ${levels.join("")}`;
  },

  "2 landmarks stand where they should"() {
    const heights = { grandHotel: heightAt(-232, -105), lighthouse: heightAt(-95, 123), pier: heightAt(140, -83), sea: heightAt(250, 60) };
    expect(heights.grandHotel > 18 && heights.lighthouse > 18 && Math.abs(heights.pier - 3.1) < 0.1 && Math.abs(heights.sea) < 0.1, JSON.stringify(heights));

    return Object.entries(heights).map(([name, height]) => `${name} ${height.toFixed(1)} m`).join(", ");
  },

  "2 nothing hangs above the sea"() {
    let highest = 0;

    // Between the beach and the marina only the pier and what stands on it rise from the water.
    for (let x = 60; x <= 280; x++) {
      for (let z = -200; z <= 60; z++) {
        highest = Math.max(highest, heightAt(x, z) || 0);
      }
    }

    expect(highest < 12, `something at ${highest.toFixed(1)} m`);

    return `nothing above ${highest.toFixed(1)} m`;
  },

  "3 the marina rises from the water"() {
    const places = { breakwater: heightAt(430, -165), restaurant: heightAt(322, -191), ship: heightAt(378, -240) };
    expect(Object.values(places).every((height) => height > 1.2), JSON.stringify(places));

    return Object.entries(places).map(([name, height]) => `${name} ${height.toFixed(1)} m`).join(", ");
  },

  "4 the gull lands, walks and takes off"() {
    expect(land(-75, 9, 62), `${body.mode} on the square`);
    const { x, z } = body.position;
    game.simulate(1, "KeyW");
    const walked = Math.hypot(body.position.x - x, body.position.z - z);
    expect(walked > 0.5, `walked ${walked.toFixed(2)} m`);
    game.input.press("Space");
    game.simulate(0.05);
    game.input.release("Space");
    game.simulate(0.5, "KeyW");
    expect(body.mode === "flying", body.mode);

    return `walked ${walked.toFixed(1)} m and took off`;
  },

  "9a the gull swims and walks ashore"() {
    start(40, 3, -30);
    const { shore } = world;
    // Straight out from the beach beside the pier.
    body.place(new Vector3(105, 1.5, 0), 0);
    sail(3, "KeyS");
    expect(body.mode === "swimming", `${body.mode}, ${shore!.offshoreAt(body.position.x, body.position.z).toFixed(1)} m from the beach`);
    view.yaw = Math.PI / 2;
    const from = body.position.x;
    sail(3, "KeyW");
    const swum = from - body.position.x;
    expect(swum > 3.5 && swum < 7, `swam ${swum.toFixed(1)} m in 3 s`);
    const between = body.position.x;
    sail(1.5, "KeyW", "ShiftLeft");
    const hurried = between - body.position.x;
    expect(hurried / 1.5 > (swum / 3) * 1.2, `only ${(hurried / 1.5).toFixed(1)} m/s in a hurry`);

    for (let i = 0; i < 40 && body.mode === "swimming"; i++) {
      sail(1, "KeyW");
    }

    expect(body.mode === "grounded", `${body.mode} at the beach`);

    return `swam ${(swum / 3).toFixed(1)} m/s, ${(hurried / 1.5).toFixed(1)} m/s in a hurry, and walked ashore`;
  },

  "9b the wind above the beach carries the gull"() {
    start(-30, 12, -75, 0.66, 10);
    let highest = 0;

    for (let i = 0; i < 24; i++) {
      // North along the coast with the sea on the right side, without beating the wings.
      const { x, z } = body.position;
      const offshore = world.shore!.offshoreAt(x, z);
      view.yaw = 0.66 + Math.max(-0.5, Math.min(0.5, (offshore + 20) * 0.03));
      view.pitch = -0.06;
      game.simulate(0.5);
      highest = Math.max(highest, body.position.y);
    }

    expect(highest > 18, `only up to ${highest.toFixed(1)} m`);

    return `from 12 m up to ${highest.toFixed(0)} m`;
  },

  "9c food can be stolen, and its owner runs after the gull"() {
    const { crowd, grudge, score } = life;
    start(-75, 12, 62);
    game.simulate(1);

    for (const { x, y, z } of crowd.people.filter(({ snack, size, isCalm }) => snack && size > 0.9 && isCalm)) {
      const before = score.points;

      if (world.collider.raycast(new Vector3(x, y + 1.2, z + 5), new Vector3(0, 0, -1), 4.4)) {
        continue;
      }

      body.place(new Vector3(x, y + 1.2, z + 5), 0);
      body.velocity.set(0, 0, -9);
      view.yaw = 0;
      view.pitch = 0;

      for (let i = 0; i < 12 && !life.loot; i++) {
        game.simulate(0.05, "KeyW");
      }

      if (life.loot) {
        const { kind } = life.loot;
        // Somebody else may have stood in the way.
        const victim = crowd.everybody.find((person) => person === grudge.items.at(-1)?.person);
        expect(victim !== undefined, "nobody is angry");
        expect(victim!.snack === null && score.points >= before + 80, `${score.points - before} points, ${victim!.snack ?? "nothing"} left`);
        // Sits down close by and waits for what comes.
        body.place(new Vector3(victim!.x + 4, victim!.y + body.radius, victim!.z), 0, "grounded");
        let shooed = false;

        for (let i = 0; i < 90 && !shooed; i++) {
          game.simulate(0.1);
          shooed = (body.mode as string) === "flying";
        }

        return `${kind}, ${score.points - before} points${shooed ? ", chased away" : ""}`;
      }
    }

    throw new Error("nobody could be robbed");
  },

  "9d the surfboard is boarded and rides the waves"() {
    const board = life.surfboard!;
    start(board.home.x, 8, board.home.z);
    game.simulate(0.1);
    body.place(board.position.clone().setY(board.position.y + 0.8), 0);
    sail(1, "KeyS");
    expect(body.mode === "riding", `${body.mode} at ${body.position.toArray().map((value) => value.toFixed(1)).join(" ")}`);
    // Along the coast, away from the pier.
    view.yaw = -2.6;
    sail(6, "KeyW");
    const { speed } = board;
    expect(speed > 3.5 && body.mode === "riding", `${speed.toFixed(1)} m/s, ${body.mode}`);
    game.input.press("Space");
    game.simulate(0.05);
    game.input.release("Space");
    expect(board.isAirborne, "did not jump");
    sail(2);
    run(0.1);

    return `${speed.toFixed(1)} m/s, jumped`;
  },

  "9e the way below the pier is free"() {
    const { from: [ax, az], to: [bx, bz] } = world.pier!.lane;
    const yaw = Math.atan2(-(bx - ax), -(bz - az));
    const length = Math.hypot(bx - ax, bz - az);
    const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
    start(ax + dx * 60, 1.9, az + dz * 60, yaw, 12);
    view.pitch = 0.04;
    let lowest = Infinity;

    for (let i = 0; i < 300 && body.position.x < bx - 25; i++) {
      // Back to the middle of the way whenever the gull has left it.
      const aside = (body.position.z - az) * dx - (body.position.x - ax) * dz;
      view.yaw = yaw + Math.max(-0.15, Math.min(0.15, aside * 0.15));
      // In the middle between the highest waves and the beams.
      view.pitch = Math.max(-0.15, Math.min(0.15, (1.9 - body.position.y) * 0.25));
      game.simulate(0.05, "KeyW");
      lowest = Math.min(lowest, body.speed);
    }

    expect(body.position.x > bx - 30 && lowest > 5, `stopped at ${body.position.x.toFixed(0)} of ${bx.toFixed(0)}, ${lowest.toFixed(1)} m/s`);
    expect(body.position.y < 2.8, `${body.position.y.toFixed(1)} m high`);

    return `flew ${(length - 85).toFixed(0)} m below the deck`;
  },

  "9f the seller of corn comes, shouts and can be robbed"() {
    const seller = life.seller!;
    const { score } = life;
    const waitThere = () => body.place(new Vector3(112, 9, 110), 0);
    start(112, 9, 110);
    seller.untilWalk = 0;
    let time = 0;

    for (; time < 90 && !(seller.isOut && Math.hypot(seller.x - 112, seller.z - 110) < 20); time++) {
      waitThere();
      run(1);
    }

    expect(seller.isOut && world.shore!.offshoreAt(seller.x, seller.z) < -2, `not there after ${time} s`);
    const calls = [...document.querySelectorAll(".popup.speech")].map(({ textContent }) => textContent);
    expect(calls.some((text) => /kukurydz/i.test(text!)), `heard ${calls.join(", ") || "nothing"}`);
    const before = score.points;
    const hasCorn = () => life.loot?.kind === "corn";

    for (let i = 0; i < 10 && !hasCorn(); i++) {
      // Straight at his hand from the front.
      const [sin, cos] = [Math.sin(seller.yaw), Math.cos(seller.yaw)];
      body.place(new Vector3(seller.x - sin * 4 + cos * 0.17, seller.y + 1.25, seller.z - cos * 4 - sin * 0.17), seller.yaw + Math.PI);
      body.velocity.set(sin * 9, 0, cos * 9);
      view.yaw = seller.yaw + Math.PI;
      view.pitch = 0;

      for (let j = 0; j < 12 && !hasCorn(); j++) {
        game.simulate(0.05, "KeyW");
      }
    }

    expect(hasCorn() && seller.snack === null && score.points >= before + 150, `${life.loot?.kind}, ${score.points - before} points`);
    const { stock } = seller;
    waitThere();

    for (let i = 0; i < 25 && !seller.snack; i++) {
      waitThere();
      game.simulate(1);
    }

    expect(seller.snack === "corn" && seller.stock === stock, "he has nothing new in his hand");

    return `came within ${time} s, lost a cob for ${score.points - before} points, ${stock} left`;
  },

  "9g sharks come for a gull that stays on the water, and can be escaped"() {
    const sharks = life.sharks!;
    const { score, stamina } = life;

    const settle = () => {
      body.place(new Vector3(160, 1.2, 30), 0);
      sail(2, "KeyS");
      expect(body.mode === "swimming", body.mode);
    };

    const waitUntil = (isDone: () => boolean, longest: number) => {
      let time = 0;

      for (; time < longest && !isDone(); time += 0.05) {
        sail(0.05);
      }

      return time;
    };

    start(160, 3, 30);
    settle();
    const arrival = waitUntil(() => sharks.isHunting, 25) + 2;
    sail(3);
    expect(arrival > 13 && arrival < 18 && sharks.items.every(({ isHidden }) => !isHidden), `${sharks.state} after ${arrival.toFixed(0)} s`);
    const { energy } = stamina;
    const bite = waitUntil(() => body.mode === "held", 25) + 3;
    expect(body.mode === "held" && stamina.energy < energy, `${body.mode} after ${bite.toFixed(0)} s`);
    waitUntil(() => body.mode === "flying", 4);
    expect(body.mode === "flying" && body.velocity.y > 2, `${body.mode} after the bite`);

    // Now with the eyes open.
    sharks.reset();
    settle();
    sharks.onWater = 14.5;
    waitUntil(() => sharks.state === "attacking", 25);
    sail(0.4);
    const before = score.points;
    game.input.press("Space");
    game.simulate(0.05);
    game.input.release("Space");
    view.pitch = 0.3;

    for (let i = 0; i < 60 && sharks.state !== "leaving"; i++) {
      sail(0.05, "KeyW");
    }

    expect(sharks.state === "leaving" && score.points === before + 50, `${sharks.state}, ${score.points - before} points`);

    return `came after ${arrival.toFixed(0)} s, bit ${bite.toFixed(0)} s later, missed for ${score.points - before} points`;
  },

  "9h people swim, dive with a dropping and flee from sharks"() {
    const swimmers = life.swimmers!;
    const { shore } = world;
    const offshore = ({ x, z }: { x: number; z: number }) => shore!.offshoreAt(x, z);
    const wait = () => body.place(new Vector3(130, 9, 60), 0);
    start(130, 9, 60);
    sail(1);
    const { people } = swimmers;
    expect(people.length >= 5 && people.every((person) => offshore(person) > 1), `${people.length} in the water`);
    const from = people.map(({ x, z }) => ({ x, z }));

    for (let i = 0; i < 6; i++) {
      wait();
      sail(1);
    }

    const moving = people.filter(({ x, z }, i) => from[i] && Math.hypot(x - from[i].x, z - from[i].z) > 1).length;
    expect(moving > 2, `only ${moving} move`);
    let hits = 0;

    for (let i = 0; i < 25 && hits === 0; i++) {
      const target = [...people].filter(({ isBelowWater, isDirty }) => !isBelowWater && !isDirty).sort((a, b) => Math.hypot(a.x - 130, a.z - 60) - Math.hypot(b.x - 130, b.z - 60))[i % 4];
      const before = life.score.points;
      life.stamina.eat();
      body.place(new Vector3(target.x, target.y + target.height + 1.6, target.z), 0);
      body.velocity.set(0, 0, 0);
      game.simulate(1 / 60, "KeyQ");
      sail(0.7);

      if (life.score.points - before >= 100) {
        hits++;
        sail(1.6);
        expect(target.isBelowWater || !target.isDirty || target.kind === "child", "did not wash it off");
      }
    }

    expect(hits === 1, "nobody was hit");
    const sharks = life.sharks!;
    body.place(new Vector3(160, 1.2, 30), 0);
    sail(2, "KeyS");
    sharks.onWater = 14.8;
    sail(14);
    const near = people.filter(({ x, z }) => Math.hypot(x - body.position.x, z - body.position.z) < 65);
    const deep = near.filter((person) => offshore(person) > 7);
    expect(near.length > 0 && deep.length === 0, `${deep.length} of ${near.length} are still in the deep water`);

    return `${people.length} in the water, ${moving} moved, ${near.length} fled from the sharks`;
  },

  "9i people sunbathe on the towels and jump up when they are hit"() {
    const { people } = life.sunbathers!;
    expect(people.length > 25 && people.length <= world.beach!.towels.length, `${people.length} people`);
    let tries = 0;

    for (const person of people) {
      const { x, y, z } = person;
      const isOpen = (height: number) => !world.collider.raycast(new Vector3(x, y + height, z), new Vector3(0, -1, 0), height - 0.5);

      if (!isOpen(8) || person.upright > 0.1) {
        continue;
      }

      tries++;
      start(x, y + 4, z);
      game.simulate(1 / 60);
      const before = life.score.points;
      body.place(new Vector3(x, y + 4, z), 0);
      body.velocity.set(0, 0, 0);
      game.simulate(1 / 60, "KeyQ");
      body.place(new Vector3(x + 9, y + 9, z), 0);
      game.simulate(1);

      if (person.isDirty) {
        const won = life.score.points - before;
        expect(won >= 100 && person.upright > 0.8, `${won} points, ${person.upright.toFixed(1)} upright`);
        game.simulate(10);
        expect(person.upright < 0.1, "does not lie down again");

        return `${people.length} on ${world.beach!.towels.length} towels, ${won} points`;
      }
    }

    throw new Error(`nobody was hit in ${tries} tries`);
  },

  ...raceChecks("9j"),

  "9j sharks leap at those who fly low in the race"() {
    const race = life.race!;
    const ambush = life.ambush!;
    const { position, yaw } = race.seat;
    body.place(new Vector3(position.x, race.stage.y + 0.6, position.z), yaw);
    view.yaw = yaw;
    game.simulate(1.2, "KeyS");
    sail(4);
    expect(race.isRunning, race.state);
    const ring = race.rings[17].position;
    const { shark } = ambush.hunters[0];

    /** Flies from a ring to the next one, over the place of the first shark. */
    const cross = (height: number) => {
      race.passed = 18;
      ambush.hunters[0].wait = 0;
      const way = ambush.hunters[0].home.clone().sub(ring).setY(0).normalize();
      body.place(new Vector3(ring.x, height, ring.z), Math.atan2(-way.x, -way.z));
      body.velocity.copy(way).multiplyScalar(14);
      let highest = -Infinity;
      let wasBitten = false;

      for (let i = 0; i < 60 * 5 && !wasBitten; i++) {
        view.yaw = body.yaw;
        view.pitch = (height - body.position.y) * 0.2;
        game.simulate(1 / 60, "KeyW");
        highest = Math.max(highest, shark.position.y);
        wasBitten = body.isLimp;
      }

      return { highest, wasBitten };
    };

    const high = cross(7);
    expect(!high.wasBitten, "bitten 7 m above the sea");
    const low = [0, 1, 2, 3].map(() => cross(2.8));
    expect(low.some(({ highest }) => highest > 1.5), "no shark left the water");
    expect(low.some(({ wasBitten }) => wasBitten), "nobody was bitten");

    return `leapt ${Math.max(...low.map(({ highest }) => highest)).toFixed(1)} m high, bit in ${low.filter(({ wasBitten }) => wasBitten).length} of 4 low flights`;
  },

  "9e people stroll on the pier and nobody walks on water"() {
    start(140, 9, -83);

    for (let i = 0; i < 20; i++) {
      game.simulate(1);
      body.place(new Vector3(140, 9, -83), 0);
    }

    const { people } = life.crowd;
    const onPier = people.filter(({ x, z }) => world.pier!.below(x, z) !== null);
    const wet = people.filter(({ x, y, z }) => world.shore!.offshoreAt(x, z) > 1 && y < 1);
    expect(onPier.length > 8 && wet.length === 0, `${onPier.length} on the pier, ${wet.length} in the water`);

    return `${onPier.length} of ${people.length} on the pier`;
  },

  ...courseChecks("9k"),

  "9k booths stand on free paving in the town, and people gather around them"() {
    const ground = new Ground(world.collider);
    const places = world.plan.food.filter(({ at }) => at.x < -90).map(({ at }) => at);
    expect(places.length >= 5, `${places.length} booths`);

    for (const { x, y, z } of places) {
      const spot = ground.openAir(x, z);
      expect(spot !== null && Math.abs(spot.y - y) < 0.35, `no free paving at ${x.toFixed(0)} ${z.toFixed(0)}`);
    }

    start(-300, 12, 252);
    hover(-300, 12, 252, 15);
    const near = life.crowd.people.filter(({ x, z }) => places.some((at) => Math.hypot(at.x - x, at.z - z) < 12)).length;
    expect(near >= 4, `only ${near} people near the booths`);

    return `${places.length} booths, ${near} people near those of Monciak`;
  },

  "9l guests of the cafés can be robbed, run after the gull and sit down again"() {
    const { diners, waiters } = life.town!.cafes;
    const { score, grudge } = life;
    const counts = `${diners.length} guests and ${waiters.length} waiters`;
    expect(diners.length > 100 && waiters.length > 5, counts);
    let tries = 0;

    for (const diner of diners.filter(({ snack }) => snack)) {
      const { x, y, z, yaw } = diner;
      // From the side of the table, below the umbrella.
      const from = new Vector3(x - Math.sin(yaw) * 4, y + 1.25, z - Math.cos(yaw) * 4);

      if (Math.hypot(x + 250, z - 190) > 90 || world.collider.raycast(from, new Vector3(Math.sin(yaw), 0, Math.cos(yaw)), 3.4)) {
        continue;
      }

      tries++;
      start(from.x, from.y, from.z, yaw + Math.PI, 9);
      view.pitch = 0;
      const before = score.points;

      for (let i = 0; i < 12 && !life.loot; i++) {
        game.simulate(0.05, "KeyW");
      }

      if (!life.loot || diner.snack) {
        continue;
      }

      const won = score.points - before;
      expect(won >= 80 && grudge.items.some(({ person }) => person === diner), `${won} points, nobody is angry`);
      // Waits on the ground within reach of the guest, or further up when that is not possible.
      let farthest = 0;

      hover(x + 6, y + 2.5, z + 6, 9, () => {
        farthest = Math.max(farthest, Math.hypot(diner.x - x, diner.z - z));

        return grudge.items.length === 0;
      });

      const time = hover(x + 12, y + 14, z + 12, 120, () => diner.isSettled && diner.snack !== null);
      expect(farthest > 0.5 && Math.hypot(diner.x - x, diner.z - z) < 0.1 && diner.snack !== null, `${farthest.toFixed(1)} m away, not back after ${time.toFixed(0)} s`);

      return `${counts}, lost something for ${won} points, ran ${farthest.toFixed(1)} m and had something new after ${time.toFixed(0)} s`;
    }

    throw new Error(`nobody was robbed in ${tries} tries`);
  },

  "9l nobody in the town sits in a wall, and everybody finds the way back"() {
    const town = life.town!;
    const [x, z] = [-215, 180];
    start(x, 40, z);
    hover(x, 40, z, 1);
    const locals = [...town.cafes.diners, ...Object.values(town.audiences).flat(), town.statue, town.accordionist];
    const inWalls = locals.filter(isInWall);
    expect(inWalls.length === 0, inWalls.map((person) => `${person.x.toFixed(0)} ${person.z.toFixed(0)}`).join(", "));
    const near = locals.filter((person) => Math.hypot(person.x - x, person.z - z) < 110);

    for (const person of near) {
      person.hit();
    }

    hover(x, 40, z, 5);
    const gone = near.filter(({ awayFor }) => awayFor > 0).length;
    const time = hover(x, 40, z, 100, () => near.every(({ isSettled }) => isSettled));
    const lost = near.filter(({ isSettled }) => !isSettled);
    // Somebody who ran around many corners may still be looking for the way.
    expect(gone > near.length * 0.9 && lost.length < near.length * 0.04, `${lost.length} of ${near.length} are not back: ${lost.map((person) => `${person.x.toFixed(0)} ${person.z.toFixed(0)}`).join(", ")}`);

    return `${locals.length} people in free places, ${near.length - lost.length} of ${near.length} near the square were back after ${(time + 5).toFixed(0)} s`;
  },

  "9l waiters walk from table to table and not through walls"() {
    const { waiters } = life.town!.cafes;
    start(-245, 30, 180);
    hover(-245, 30, 180, 1);
    const near = waiters.filter(({ x, z }) => Math.hypot(x + 245, z - 180) < 90);
    const walked = near.map(() => 0);
    let inWalls = 0;

    for (let i = 0; i < 40; i++) {
      const from = near.map(({ x, z }) => [x, z]);
      hover(-245, 30, 180, 1);

      for (const [k, waiter] of near.entries()) {
        walked[k] += Math.hypot(waiter.x - from[k][0], waiter.z - from[k][1]);
        inWalls += Number(isInWall(waiter));
      }
    }

    expect(near.length >= 3 && Math.min(...walked) > 3, `${walked.map((metres) => metres.toFixed(0)).join(", ")} m`);
    // Thin remains of scanned trees hang in the air here and there.
    expect(inWalls <= near.length, `${inWalls} times in a wall`);

    return `${near.length} waiters walked ${walked.map((metres) => metres.toFixed(0)).join(", ")} m in 40 s`;
  },

  "9m the living statue jumps down when it is hit, and is back later"() {
    const { statue } = life.town!;
    const { x, y, z } = statue;
    start(x + 12, y + 9, z);
    hover(x + 12, y + 9, z, 3);
    expect(Math.hypot(statue.x - x, statue.y - y, statue.z - z) < 1e-6 && statue.panic < 0.01, "does not stand still");
    const points = dropOn(statue);
    expect(statue.isDirty && points >= 250, `${points} points`);
    let farthest = 0;

    hover(x + 12, y + 9, z, 6, () => {
      farthest = Math.max(farthest, Math.hypot(statue.x - x, statue.z - z));

      return false;
    });

    expect(farthest > 5 && statue.y < y - 0.4, `${farthest.toFixed(1)} m away`);
    const time = hover(x + 12, y + 9, z, 90, () => statue.isSettled);
    expect(statue.isSettled && Math.abs(statue.y - y) < 0.05, `not back after ${time.toFixed(0)} s`);

    return `${points} points, ran ${farthest.toFixed(0)} m and was back after ${(time + 6).toFixed(0)} s`;
  },

  "9m the man with the accordion plays for whoever is near, and grumbles after a hit"() {
    const { accordionist } = life.town!;
    const { x, y, z } = accordionist;
    start(x + 200, 40, z);
    hover(x + 200, 40, z, 1);
    expect(!accordionist.isPlaying, "plays for nobody");
    hover(x + 8, y + 8, z + 8, 2);
    expect(accordionist.isPlaying, "does not play");
    const points = dropOn(accordionist);
    expect(points >= 200 && !accordionist.isPlaying, `${points} points`);
    const time = hover(x + 8, y + 8, z + 8, 20, () => accordionist.isPlaying);
    expect(time > 3 && time < 12 && Math.hypot(accordionist.x - x, accordionist.z - z) < 0.1, `${time.toFixed(1)} s`);

    return `${points} points, played on after ${time.toFixed(0)} s`;
  },

  "9n a concert begins in the shell and is over when the singer is hit"() {
    const { concert, audiences } = life.town!;
    const { x, y, z } = concert.middle;
    const wait = (longest: number, isDone: () => boolean) => hover(x + 9, y + 9, z + 7, longest, isDone);
    start(x + 9, y + 9, z + 7);
    const arrival = wait(70, () => concert.act === "coming");
    expect(arrival > 25 && arrival < 65, `${concert.act} after ${arrival.toFixed(0)} s`);
    wait(15, () => (concert.playedFor ?? 0) > 4);
    expect(concert.people.length === 3 && audiences.stage.length >= 10, `${concert.people.length} artists for ${audiences.stage.length} people`);
    const swaying = audiences.stage.filter(({ sway }) => sway > 0.8).length;
    expect(swaying > audiences.stage.length * 0.7, `only ${swaying} move`);
    const points = dropOn(concert.singer);
    wait(0.1, () => false);
    expect(points >= 1000 && (concert.act as string) === "shocked", `${points} points, ${concert.act}`);
    wait(20, () => concert.act === "away");
    expect(concert.people.length === 0, `${concert.people.length} are still there`);

    // And now somebody flies into her.
    start(x + 9, y + 9, z + 7);
    wait(90, () => (concert.playedFor ?? 0) > 1);
    const { singer } = concert;
    const before = life.score.points;
    const way = new Vector3(-Math.sin(singer.yaw), 0, -Math.cos(singer.yaw));
    body.place(new Vector3(singer.x, singer.y + 1.1, singer.z).addScaledVector(way, 3.5), singer.yaw + Math.PI);
    body.velocity.copy(way).multiplyScalar(-9);
    view.yaw = singer.yaw + Math.PI;
    view.pitch = 0;

    for (let i = 0; i < 15 && !singer.wasHit; i++) {
      game.simulate(0.05, "KeyW");
    }

    const won = life.score.points - before;
    expect(singer.wasHit && !singer.isDirty && won >= 1000, `${won} points for flying into her`);

    return `began after ${arrival.toFixed(0)} s, ${swaying} of ${audiences.stage.length} listeners swayed, ${points} points for a dropping and ${won} for a bump`;
  },

  "7 every shader compiles"() {
    run(0.2);
    const programs = game.renderer.info.programs as unknown as { cacheKey: string; diagnostics?: { runnable: boolean } }[];
    const broken = programs.filter(({ diagnostics }) => diagnostics && !diagnostics.runnable);
    expect(broken.length === 0, broken.map(({ cacheKey }) => cacheKey.slice(0, 40)).join(", "));

    return `${programs.length} programs`;
  },
};
