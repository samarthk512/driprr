import type { Metadata } from "next";
import { WardrobeView } from "@/components/wardrobe-view";

export const metadata: Metadata = { title: "Your clothes" };

export default function WardrobePage() {
  return <WardrobeView />;
}
