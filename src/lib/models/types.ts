export type Progress = { state: "making" } | { state: "failed" } | { state: "ready"; file: Uint8Array };

/** Makes a 3D model from one photo. Every `submit` that succeeds costs money. */
export interface ModelMaker {
  /** Returns the maker's id for the job. */
  submit(photoUrl: string): Promise<string>;
  check(requestId: string): Promise<Progress>;
}

/** The maker said no, so nothing was started and nothing is charged. */
export class MakerRefused extends Error {
  override name = "MakerRefused";
  constructor(readonly status: number) {
    super(`The 3D service refused the request (HTTP ${status})`);
  }
}

/** No clear answer. After `submit`, the job may or may not be running. */
export class MakerUnavailable extends Error {
  override name = "MakerUnavailable";
}
