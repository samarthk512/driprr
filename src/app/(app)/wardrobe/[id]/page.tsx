import type { Metadata } from "next";
import { Suspense } from "react";
import { GarmentDetail, GarmentDetailSkeleton } from "@/components/garment-detail";

export const metadata: Metadata = { title: "Item" };

export default function GarmentPage({ params }: PageProps<"/wardrobe/[id]">) {
  return (
    <Suspense fallback={<GarmentDetailSkeleton />}>
      {params.then(({ id }) => (
        <GarmentDetail key={id} id={id} />
      ))}
    </Suspense>
  );
}
