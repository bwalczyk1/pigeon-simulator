import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createBird } from "../src/life/bird-model.ts";
import { IDLE_CONTROLS, PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { GULL, PIGEON, RAVEN, type Species } from "../src/pigeon/species.ts";
import { Collider } from "../src/world/collider.ts";

const STEP = 1 / 60;

function launch({ tuning }: Species, height = 60): PigeonBody {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new Vector3(), "ground");
  const body = new PigeonBody(collider, { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000 }, tuning);
  body.place(new Vector3(0, height, 1500), 0);
  body.velocity.set(0, 0, -11);

  return body;
}

const glide = (body: PigeonBody, seconds: number, aimPitch = -0.08) => {
  for (let i = 0; i < seconds / STEP; i++) {
    body.step({ ...IDLE_CONTROLS, aimPitch }, STEP);
  }
};

describe("the gull", () => {
  it("glides further than the pigeon", () => {
    // Metres of height that every metre of the way costs, with speed counted as height.
    const [gull, pigeon] = [GULL, PIGEON].map((species) => {
      const body = launch(species);
      const energy = () => body.position.y + body.speed ** 2 / (2 * species.tuning.gravity);
      const before = energy();
      glide(body, 6);

      return (before - energy()) / (1500 - body.position.z);
    });

    expect(gull).toBeLessThan(pigeon * 0.75);
  });

  it("rises in the wind without beating its wings, and only there", () => {
    const body = launch(GULL, 20);
    body.wind = ({ y }) => (y < 45 ? 2.4 : 0);
    glide(body, 25);

    expect(body.position.y).toBeGreaterThan(30);
    expect(body.position.y).toBeLessThan(60);
    expect(body.speed).toBeGreaterThan(5);
  });

  it("stands with its feet on the ground", () => {
    const body = launch(GULL, 2);

    for (let i = 0; i < 5 / STEP && body.mode === "flying"; i++) {
      body.step({ ...IDLE_CONTROLS, brake: true }, STEP);
    }

    expect(body.mode).toBe("grounded");
    glide(body, 1);
    expect(body.position.y).toBeCloseTo(body.radius, 1);
    expect(body.radius).toBeCloseTo(0.12 * GULL.size, 5);
  });

  it("has longer wings than the pigeon and the same pose", () => {
    const [gull, pigeon] = [GULL, PIGEON].map(({ look, size }) => {
      const geometry = createBird(look);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;

      return { span: (max.x - min.x) * size, feet: min.y };
    });

    expect(gull.span).toBeGreaterThan(1.3);
    expect(gull.span).toBeGreaterThan(pigeon.span * 1.8);
    expect(gull.feet).toBeCloseTo(pigeon.feet, 2);
  });
});

describe("the raven", () => {
  const loss = (species: Species) => {
    const body = launch(species);
    const energy = () => body.position.y + body.speed ** 2 / (2 * species.tuning.gravity);
    const before = energy();
    glide(body, 6);

    return (before - energy()) / (1500 - body.position.z);
  };

  it("glides better than the pigeon and turns faster than the gull", () => {
    expect(loss(RAVEN)).toBeLessThan(loss(PIGEON) * 0.85);
    expect(RAVEN.tuning.flight.turnRate).toBeGreaterThan(GULL.tuning.flight.turnRate);
  });

  it("flies above the mountain of its map, but not without end", () => {
    const body = launch(RAVEN, 380);

    for (let i = 0; i < 60 / STEP; i++) {
      body.step({ ...IDLE_CONTROLS, aimPitch: 0.5, flap: true }, STEP);
    }

    expect(body.position.y).toBeGreaterThan(400);
    expect(body.position.y).toBeLessThan(520);
  });

  it("steals like the gull, and is larger with a longer tail", () => {
    expect([PIGEON, GULL, RAVEN].map(({ isThief }) => isThief)).toEqual([false, true, true]);
    expect(RAVEN.size).toBeGreaterThan(GULL.size);

    const [raven, pigeon] = [RAVEN, PIGEON].map(({ look }) => {
      const geometry = createBird(look);
      geometry.computeBoundingBox();

      return geometry.boundingBox!;
    });

    expect(raven.max.z).toBeGreaterThan(pigeon.max.z + 0.03);
    expect(raven.min.y).toBeCloseTo(pigeon.min.y, 2);
  });
});
