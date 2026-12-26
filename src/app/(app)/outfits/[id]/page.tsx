import type { Metadata } from "next";
import { Suspense } from "react";
import { OutfitDetail, OutfitDetailSkeleton } from "@/components/outfit-detail";

export const metadata: Metadata = { title: "Outfit" };

export default function OutfitPage({ params }: PageProps<"/outfits/[id]">) {
  return (
    <Suspense fallback={<OutfitDetailSkeleton />}>
      {params.then(({ id }) => (
        <OutfitDetail key={id} id={id} />
      ))}
    </Suspense>
  );
}
