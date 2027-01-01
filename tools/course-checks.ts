/** The check of the obstacle courses, which is the same on every map. */
import { expect, game, start } from "./browser-game.ts";

const { pigeon, view, life, world } = game;
const { body } = pigeon;

/** `stage` is the row in docs/verification.md. */
export const courseChecks = (stage: string): Record<string, () => string> => ({
  [`${stage} every obstacle course can be flown in time, and no ring is hidden`]() {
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
});
