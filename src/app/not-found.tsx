import { LinkButton } from "@/components/button";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-24">
      <h1 className="type-wide text-2xl">There is nothing at this address</h1>
      <p className="mt-3 text-muted">The link may be old, or the item was deleted.</p>
      <LinkButton href="/wardrobe" className="mt-6">
        Go to your wardrobe
      </LinkButton>
    </main>
  );
}
