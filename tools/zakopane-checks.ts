/** Checks of the map of Zakopane, run by browser-checks.ts when that map is open. */
import { Vector3 } from "three";
import { CAR } from "../src/life/funicular-model.ts";
import { nearestIn } from "../src/pigeon/pigeon-body.ts";
import { STALL } from "../src/props/highland-stalls.ts";
import type { PropLayout } from "../src/world/prop-layout.ts";
import { expect, game, heightAt, land, start, wait } from "./browser-game.ts";

const { pigeon, view, life, world } = game;
const { body } = pigeon;
const { collider, manifest } = world;
/** Height above the sea of the lowest numbers on the map. */
const SEA = 800;

/** Highest point within some metres of a place. */
function highestAround(x: number, z: number, reach: number): number {
  let highest = -Infinity;

  for (let dx = -reach; dx <= reach; dx++) {
    for (let dz = -reach; dz <= reach; dz++) {
      highest = Math.max(highest, heightAt(x + dx, z + dz));
    }
  }

  return highest;
}

/** Draws until something has arrived, no matter whether the browser draws this tab by itself. */
async function drawUntil(isThere: () => boolean, seconds: number): Promise<void> {
  for (let i = 0; i < seconds * 10 && !isThere(); i++) {
    game.render(1, 1 / 60);
    await wait(100);
  }
}

export const ZAKOPANE_CHECKS: Record<string, (layout: PropLayout) => string | Promise<string>> = {
  async "2 all tiles are shown"() {
    await drawUntil(() => world.tiles.levels.every((level) => level >= 0), 20);
    const { levels } = world.tiles;
    expect(levels.length === 60 && levels.every((level) => level >= 0), `levels ${levels.join("")}`);

    return `${levels.length} tiles, levels ${levels.join("")}`;
  },

  "2 no gaps between the tiles"() {
    const half = manifest.tileSize / 2;
    const gaps: string[] = [];
    let places = 0;

    for (const { center } of manifest.tiles) {
      for (const [dx, dz] of [[1, 0], [0, 1]]) {
        if (!manifest.tiles.some((tile) => tile.center.x === center.x + dx * manifest.tileSize && tile.center.z === center.z + dz * manifest.tileSize)) {
          continue;
        }

        for (let along = -half + 2; along < half; along += 4) {
          const [x, z] = [center.x + dx * half + dz * along, center.z + dz * half + dx * along];
          // What lies below the tiles is found through a gap.
          const [here, before, after] = [0, -0.6, 0.6].map((aside) => heightAt(x + dx * aside, z + dz * aside));
          places++;

          if (!(here > Math.min(before, after) - 1.6)) {
            gaps.push(`${x.toFixed(0)} ${z.toFixed(0)}`);
          }
        }
      }
    }

    expect(gaps.length < places * 0.004, `${gaps.length} of ${places}: ${gaps.slice(0, 8).join(", ")}`);

    return `${places} places on the borders, ${gaps.length} of them with a step`;
  },

  "2 landmarks stand where they should"() {
    const heights = {
      church: highestAround(139, 263, 24) - heightAt(104, 315),
      mast: highestAround(-859, -965, 14) - heightAt(-835, -935),
      lowerStation: heightAt(-184, 67) - heightAt(-140, 90),
      krupowki: heightAt(430, 574),
      gubalowka: heightAt(-1075, -860),
    };

    const fits =
      heights.church > 20 && heights.mast > 20 && heights.lowerStation > 4 && Math.abs(heights.krupowki - 39) < 3 && Math.abs(heights.gubalowka - 321) < 4;

    expect(fits, JSON.stringify(heights));

    return Object.entries(heights).map(([name, height]) => `${name} ${height.toFixed(1)} m`).join(", ");
  },

  "2 mountains stand on the horizon"() {
    const { terrain } = world;
    const peaks = { giewont: [-950, 5370, 1895], kasprowy: [2541, 7438, 1987], swinica: [4568, 8800, 2301], gubalowka: [-955, -921, 1123] };

    const heights = Object.entries(peaks).map(([name, [x, z, height]]) => {
      const found = terrain!.heightAt(x, z) + SEA;
      expect(Math.abs(found - height) < 70, `${name} is ${found.toFixed(0)} m high`);

      return `${name} ${found.toFixed(0)} m`;
    });

    expect(game.camera.far > 15000, `nothing can be seen beyond ${game.camera.far} m`);

    return heights.join(", ");
  },

  "4 the raven lands, walks and takes off in the street and at the top"() {
    const walks = [[430, 574], [-1075, -860]].map(([x, z]) => {
      expect(land(x, heightAt(x, z) + 7, z), `${body.mode} at ${x} ${z}`);
      const from = body.position.clone();
      game.simulate(1, "KeyW");
      const walked = Math.hypot(body.position.x - from.x, body.position.z - from.z);
      expect(walked > 0.5, `walked ${walked.toFixed(2)} m at ${x} ${z}`);
      game.input.press("Space");
      game.simulate(0.05);
      game.input.release("Space");
      game.simulate(0.5, "KeyW");
      expect(body.mode === "flying", body.mode);

      return `${walked.toFixed(1)} m at a height of ${from.y.toFixed(0)} m`;
    });

    return `walked ${walks.join(" and ")}`;
  },

  "9b the wind along the slope carries the raven"() {
    const from = heightAt(-760, -560) + 25;
    start(-760, from, -560, -0.75, 11);
    let highest = 0;

    for (let i = 0; i < 40; i++) {
      // Back and forth along the slope without beating the wings.
      view.yaw = Math.floor(i / 10) % 2 === 0 ? -0.75 : -0.75 + Math.PI;
      view.pitch = -0.05;
      game.simulate(0.5);
      highest = Math.max(highest, body.position.y);
    }

    expect(highest > from + 15, `from ${from.toFixed(0)} m only up to ${highest.toFixed(0)} m`);
    expect(world.updraft!.updraftAt({ x: 430, y: 70, z: 574 }) < 1, "the wind rises above the street, too");

    return `from ${from.toFixed(0)} m up to ${highest.toFixed(0)} m`;
  },

  "3 the edge of the map pushes the raven back"() {
    const parts = world.area.parts!;
    let farthest = 0;

    for (const [x, z, yaw] of [[500, 100, 0], [-900, 300, Math.PI / 2], [1000, 900, -Math.PI / 2]]) {
      start(x, heightAt(x, z) + 60, z, yaw, 15);

      for (let i = 0; i < 50; i++) {
        view.yaw = yaw;
        view.pitch = 0;
        game.simulate(0.4, "KeyW");
        farthest = Math.max(farthest, nearestIn(parts, body.position.x, body.position.z).distance);
      }
    }

    expect(farthest > 5 && farthest < 71, `${farthest.toFixed(0)} m beyond the tiles`);

    return `never more than ${farthest.toFixed(0)} m beyond the tiles`;
  },

  "9c smoked cheese can be stolen"() {
    start(430, 52, 574);
    game.simulate(1);
    const eaters = life.crowd.people.filter(({ snack, size, isCalm }) => snack === "oscypek" && size > 0.9 && isCalm);
    expect(eaters.length > 5, `only ${eaters.length} people with cheese`);

    for (const person of eaters) {
      const { x, y, z } = person;
      const before = life.score.points;

      if (collider.raycast(new Vector3(x, y + 1.2, z + 5), new Vector3(0, 0, -1), 4.4)) {
        continue;
      }

      body.place(new Vector3(x, y + 1.3, z + 5), 0);
      body.velocity.set(0, 0, -9);
      view.yaw = 0;
      view.pitch = 0;

      for (let i = 0; i < 12 && !life.loot; i++) {
        game.simulate(0.05, "KeyW");
      }

      if (life.loot) {
        expect(life.loot.kind === "oscypek" && life.score.points >= before + 80, `${life.loot.kind}, ${life.score.points - before} points`);

        return `${eaters.length} people with cheese, one of them robbed for ${life.score.points - before} points`;
      }
    }

    throw new Error("nobody could be robbed");
  },

  "10 booths stand on free ground and can be landed on"() {
    const places = world.plan.meetingPoints;
    const blocked = places.filter(({ x, z }) => !life.crowd || collider.groundBelow(new Vector3(x, collider.sky, z), collider.sky + 150)?.kind !== "ground");
    expect(blocked.length <= 2, `${blocked.length} of ${places.length} have something in front: ${blocked.map(({ x, z }) => `${x.toFixed(0)} ${z.toFixed(0)}`).join(", ")}`);
    const roof = collider.groundBelow(new Vector3(370.9, 60, 541.5), 60)!;
    expect(roof.kind === "prop" && roof.point.y - 37 > STALL.height, `${roof.kind} at ${roof.point.y.toFixed(1)} m`);
    expect(land(370.9, roof.point.y + 0.6, 541.5) && body.position.y > 37 + STALL.height, `${body.mode} at ${body.position.y.toFixed(1)} m`);

    return `${places.length} booths, landed on one at ${body.position.y.toFixed(1)} m`;
  },

  "10 highlanders walk among the tourists"() {
    start(430, 60, 574);
    game.simulate(0.5);
    const count = (kind: string) => life.crowd.people.filter((person) => person.kind === kind).length;
    const [men, women] = [count("highlander"), count("highlandWoman")];
    expect(men > 3 && women > 3, `${men} men and ${women} women`);

    return `${men} men and ${women} women of ${life.crowd.people.length} people`;
  },

  "11 the funicular carries the raven to the top"() {
    const funicular = life.funicular!;
    funicular.reset();
    const [car, other] = funicular.cars;
    const { x, y, z } = car.position;
    expect(land(x, y + CAR.roof + 2.5, z), `${body.mode} above the car`);
    const from = body.position.y;
    expect(from > y + CAR.roof - 0.3, `sits at ${(from - y).toFixed(1)} m above the rails`);
    let seconds = 0;
    let nearest = Infinity;

    for (; seconds < 200 && funicular.way < funicular.length; seconds++) {
      game.simulate(1);
      nearest = Math.min(nearest, car.position.distanceTo(other.position));
      expect(body.mode === "grounded", `${body.mode} after ${seconds} s, ${funicular.way.toFixed(0)} m`);
    }

    expect(body.position.y - from > 250, `only ${(body.position.y - from).toFixed(0)} m higher`);
    expect(nearest > CAR.width, `the cars came ${nearest.toFixed(1)} m close`);

    return `${(body.position.y - from).toFixed(0)} m higher after ${seconds} s, passing the other car at ${nearest.toFixed(1)} m`;
  },

  "12 the snowboard goes down the slope with a trick from every kicker"() {
    const { snowboard, piste } = life;
    const board = snowboard!;
    const slope = piste!;
    start(0, 400, 0);
    board.reset();
    const { x, y, z } = board.position;
    body.place(new Vector3(x, y + 1, z), board.yaw);
    body.velocity.set(0, -1, 0);
    view.yaw = board.yaw;
    game.simulate(1, "KeyS");
    expect(board.isRidden, `${body.mode} beside the board`);
    const jumped = new Set<number>();
    const before = life.score.points;
    let fastest = 0;
    let seconds = 0;

    for (; seconds < 45; seconds += 1 / 60) {
      const way = slope.wayAt(board.position.x, board.position.z);
      expect(way !== null, `left the slope at ${board.position.x.toFixed(0)} ${board.position.z.toFixed(0)}`);

      if (way! >= slope.finish + 30) {
        break;
      }

      const ahead = slope.at(Math.min(slope.length, way! + 14));
      view.yaw = Math.atan2(board.position.x - ahead.x, board.position.z - ahead.z);
      const edge = world.plan.piste!.kickers.find((kicker) => way! >= kicker - 2 && way! < kicker && !jumped.has(kicker));

      if (edge !== undefined) {
        jumped.add(edge);
        game.simulate(1 / 60, "KeyW", "Space");
      }

      game.simulate(1 / 60, "KeyW");
      expect(board.isRidden, `${body.mode} at ${way} m`);
      fastest = Math.max(fastest, board.speed);
    }

    const points = life.score.points - before;
    expect(jumped.size === 3 && points > 1000, `${points} points after ${jumped.size} kickers`);
    expect(fastest > 13 && fastest < 20, `${fastest.toFixed(1)} m/s`);

    return `${slope.length.toFixed(0)} m and ${(slope.at(0).y - slope.at(slope.finish).y).toFixed(0)} m down in ${seconds.toFixed(0)} s at up to ${fastest.toFixed(1)} m/s, ${points} points`;
  },

  "12 nothing sticks out of the slope for the snowboard"() {
    const slope = life.piste!;
    let highest = 0;

    for (let way = 2; way < slope.length - 1; way++) {
      for (let aside = -6; aside <= 6; aside++) {
        const { x, y, z } = slope.at(way, aside);
        const hit = collider.groundBelow(new Vector3(x, collider.sky, z), collider.sky + 150)!;
        highest = Math.max(highest, hit.kind === "city" ? hit.point.y - y : 0);
      }
    }

    expect(highest < 0.45, `${highest.toFixed(2)} m above the snow`);

    return `nothing higher than ${(highest * 100).toFixed(0)} cm`;
  },

  "13 the White Bear is photographed, sat on and hit"() {
    const photos = life.photos!;
    const { bear } = photos;
    expect(photos.people.length === 6, `${photos.people.length} people around him`);
    expect(land(bear.x, bear.face + 1.7, bear.z) && body.position.y > bear.face, `${body.mode} ${(body.position.y - bear.y).toFixed(1)} m above his feet`);
    game.simulate(20);
    const bombed = life.score.points;
    expect(bombed >= 250 && body.position.y > bear.face, `${bombed} points for getting into the picture`);

    for (let i = 0; i < 6 && bear.isTarget; i++) {
      body.place(new Vector3(bear.x, bear.y + 8, bear.z), 0);
      body.velocity.set(0, 0, 0);
      game.simulate(1 / 60, "KeyS", "KeyQ");
      game.simulate(1.2, "KeyS");
    }

    const points = life.score.points - bombed;
    expect(!bear.isTarget && !bear.isDressed && points >= 1000, `${points} points for hitting him`);
    game.simulate(8);
    expect(bear.isDressed && !bear.isTarget, "his head is not where it belongs");

    return `${bombed} points for getting into the picture, ${points} for hitting him`;
  },

  "6e nothing stands in the way of the courses"() {
    const { items } = life.courses!;
    const blocked: string[] = [];

    for (const [i, { rings }] of items.entries()) {
      for (const [k, { position }] of rings.slice(1).entries()) {
        const from = rings[k].position;
        const way = position.clone().sub(from);
        const length = way.length();

        if (collider.raycast(from, way.divideScalar(length), length)) {
          blocked.push(`${i + 1}: ${k + 1}–${k + 2}`);
        }
      }
    }

    expect(items.length >= 3 && blocked.length === 0, `blocked ${blocked.join(", ")}`);

    return items.map(({ rings, time }) => `${rings.length} rings in ${time} s, ${(rings.at(-1)!.position.y - rings[0].position.y).toFixed(0)} m`).join("; ");
  },

  async "9 textures arrive close to the raven"() {
    start(430, 52, 574);
    await drawUntil(() => world.tiles.progress === 1 && world.tiles.levels.includes(0), 20);
    const { levels } = world.tiles;
    expect(levels.includes(0) && levels.includes(1), `levels ${levels.join("")}`);

    return `levels ${levels.join("")}`;
  },
};
