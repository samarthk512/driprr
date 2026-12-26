import { redirect } from "next/navigation";

/** The daily outfit will live here. Until it exists, the wardrobe is the home screen. */
export default function Home() {
  redirect("/wardrobe");
}
