import { Group, type InstancedMesh, Vector3 } from "three";
import type { MapPlan } from "../maps/map-plan.ts";
import { ChristmasMarket } from "../props/christmas-market.ts";
import type { PropReach } from "../props/prop-set.ts";
import { Props, sunlightTest } from "../props/props.ts";
import type { Collider } from "./collider.ts";
import type { PropLayout } from "./prop-layout.ts";
import { retry } from "./retry.ts";

/** Our own models that stand around on the ground: lamps, benches, trees, cars and in winter a market. */
export class Furniture {
  readonly group = new Group();
  /** Where everything stands. */
  readonly layout: Promise<PropLayout>;
  /** Known as soon as the height of the paving is. */
  market: ChristmasMarket | null = null;
  private readonly plan: MapPlan;
  private readonly props: Promise<Props>;
  private shown: Props | null = null;
  private isChristmas = false;

  constructor(plan: MapPlan, url: string) {
    this.plan = plan;
    this.layout = this.loadLayout(url);
    this.props = this.layout.then((layout) => new Props(layout, plan.createRepairs()));
  }

  /** Puts the models into the world and returns those that cast shadows. */
  async show(): Promise<InstancedMesh[]> {
    const props = await this.props;
    this.group.add(props.group);
    this.shown = props;

    return props.meshes;
  }

  set christmas(isChristmas: boolean) {
    this.isChristmas = isChristmas;
    this.shown?.recolor();

    if (this.market) {
      this.market.open = isChristmas;
    }
  }

  update(viewpoint: Vector3, reach: PropReach): void {
    this.shown?.update(viewpoint, reach);
    this.market?.update(viewpoint, reach);
  }

  /** The market needs the ground below it. */
  async loadCollision(collider: Collider): Promise<void> {
    (await this.props).addTo(collider);

    if (this.plan.attractions.includes("christmasMarket")) {
      this.market = new ChristmasMarket(await this.layout, (x, z) => collider.groundBelow(new Vector3(x, 60, z), 100)?.point.y ?? 1);
      this.market.addTo(collider);
      this.market.open = this.isChristmas;
      this.group.add(this.market.group);
    }
  }

  /** Call when the buildings can be hit by rays. */
  async shade(collider: Collider): Promise<void> {
    (await this.props).shade(sunlightTest(collider));
  }

  private loadLayout(url: string): Promise<PropLayout> {
    return retry(async () => {
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`${url}: ${response.status}`);
      }

      const layout = (await response.json()) as PropLayout;

      return { ...layout, cars: layout.cars.filter((car) => this.plan.isRealCar(car)) };
    });
  }
}
