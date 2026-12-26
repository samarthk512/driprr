import { redirect } from "next/navigation";

/** Always a redirect, so there is no page here to show instantly. */
export const instant = false;

/** The daily outfit will live here. Until it exists, the wardrobe is the home screen. */
export default function Home() {
  redirect("/wardrobe");
}
