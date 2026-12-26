import type { Metadata } from "next";
import { Review } from "@/components/review";

export const metadata: Metadata = { title: "Review" };

export default function ReviewPage() {
  return <Review />;
}
