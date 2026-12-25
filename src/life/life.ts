import { Color, Group, type Scene, Vector3 } from "three";
import type { QualityLevel } from "../settings.ts";
import type { World } from "../world/world.ts";
import { Crowd } from "./crowd.ts";
import { Decals } from "./decals.ts";
import { Ground } from "./ground.ts";

const MOST_PEOPLE = 160;
const SHADOW = new Color("#9a9fb8");

/** Everything alive around the player. */
export class Life {
  readonly crowd: Crowd;
  private readonly group = new Group();
  private readonly shadows = new Decals("shadow", MOST_PEOPLE);
  private readonly world: World;
  private started = false;

  constructor(scene: Scene, world: World) {
    this.world = world;
    this.crowd = new Crowd(new Ground(world.collider), MOST_PEOPLE);
    this.group.add(this.crowd.group, this.shadows.mesh);
    scene.add(this.group);
  }

  step(center: Vector3, level: QualityLevel, dt: number): void {
    // Before all buildings are known, their insides would count as open ground.
    if (!this.world.isSolid) {
      return;
    }

    if (!this.started) {
      this.started = true;
      this.crowd.fill(center, level.people);
    }

    this.crowd.step(center, level.people, dt);
  }

  render(viewpoint: Vector3, level: QualityLevel): void {
    this.crowd.update(viewpoint, level.contourDistance);
    const { people } = this.crowd;
    this.shadows.count = people.length;

    for (const [i, { x, y, z, size }] of people.entries()) {
      this.shadows.set(i, { position: new Vector3(x, y, z), radius: 0.42 * size, color: SHADOW });
    }
  }
}
