/**
 * A garment's 3D model. `off`: not offered for this garment. `none`: could be made. `url` is set only when `ready`, and
 * is short-lived.
 */
export interface GarmentModel {
  state: "off" | "none" | "making" | "ready" | "failed";
  url: string | null;
}
