import type { Metadata } from "next";
import { AddPhotos } from "@/components/add-photos";

export const metadata: Metadata = { title: "Add photos" };

export default function AddPhotosPage() {
  return <AddPhotos />;
}
