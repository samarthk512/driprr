import { buildSolid } from "./build";
import type { Kind } from "./look";

export interface SolidRequest {
  cutout: Blob;
  kind: Kind;
  back: Blob | null;
}
/** The 3D file, or null when it could not be made. */
export type SolidReply = Blob | null;

const worker = self as unknown as {
  onmessage: ((event: MessageEvent<SolidRequest>) => void) | null;
  postMessage(reply: SolidReply): void;
};

worker.onmessage = async ({ data }) => {
  try {
    worker.postMessage(await buildSolid(data.cutout, data.kind, data.back));
  } catch {
    worker.postMessage(null);
  }
};
