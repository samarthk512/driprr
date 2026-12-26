import "server-only";
import { FalModelMaker } from "./fal";
import { MockModelMaker } from "./mock";
import type { ModelMaker } from "./types";

/** Null without a key: 3D is optional and paid, so the app then simply does not offer it. */
export function getModelMaker(): ModelMaker | null {
  if (process.env.MODEL_PROVIDER === "mock") return new MockModelMaker();
  const key = process.env.FAL_KEY?.trim();
  return key ? new FalModelMaker(key) : null;
}

/** How many models may ever be made, by everybody together. Each one costs about $0.30. */
export function modelLimit(): number {
  const limit = Number.parseInt(process.env.MODEL_LIMIT ?? "", 10);
  return Number.isNaN(limit) ? 4 : limit;
}
