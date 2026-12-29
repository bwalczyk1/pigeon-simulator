import { applyFilter, type Filter } from "./filters.ts";

/** Border of a postcard as shares of the shorter side; the one below has room for a greeting. */
export const FRAME = { side: 0.045, bottom: 0.13 };
const PAPER = "#fffdf6";
const INK = "#3a3550";

export interface Look {
  filter: Filter;
  isPostcard: boolean;
}

/** Copies what was just drawn, with the filter and the border that the player chose. */
export function develop(source: HTMLCanvasElement, { filter, isPostcard }: Look, greeting: string): HTMLCanvasElement {
  const { width, height } = source;
  const picture = document.createElement("canvas");
  picture.width = width;
  picture.height = height;
  const context = picture.getContext("2d", { willReadFrequently: filter.matrix !== null })!;
  context.drawImage(source, 0, 0);

  if (filter.matrix) {
    const pixels = context.getImageData(0, 0, width, height);
    applyFilter(pixels.data, filter);
    context.putImageData(pixels, 0, 0);
  }

  if (isPostcard) {
    const size = Math.min(width, height);
    const [side, bottom] = [size * FRAME.side, size * FRAME.bottom];
    context.fillStyle = PAPER;
    context.fillRect(0, 0, width, side);
    context.fillRect(0, 0, side, height);
    context.fillRect(width - side, 0, side, height);
    context.fillRect(0, height - bottom, width, bottom);
    context.fillStyle = INK;
    context.font = `700 ${Math.round(bottom * 0.4)}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(greeting, width / 2, height - bottom * 0.5, width - side * 2);
  }

  return picture;
}

/** "golab-krakow-2026-12-27-154210.jpg" */
export function fileName(beginning: string, now: Date): string {
  const parts = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0"));
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((part) => String(part).padStart(2, "0"));

  return `${beginning}-${parts.join("-")}-${time.join("")}.jpg`;
}

/** Hands the picture to the share sheet of a phone, or saves it as a file. */
export async function deliver(picture: HTMLCanvasElement, beginning: string, isPhone: boolean): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) => picture.toBlob(resolve, "image/jpeg", 0.92));

  if (!blob) {
    throw new Error("the picture is too large");
  }

  const file = new File([blob], fileName(beginning, new Date()), { type: blob.type });

  if (isPhone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });

      return;
    } catch (error) {
      // Closing the sheet is a decision, anything else a reason to save the file instead.
      if ((error as Error).name === "AbortError") {
        return;
      }
    }
  }

  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
