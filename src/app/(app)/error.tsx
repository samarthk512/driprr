"use client";

import { useEffect } from "react";
import { Button } from "@/components/button";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="mx-auto max-w-md py-24">
      <h1 className="type-wide text-2xl">This page stopped working</h1>
      <p className="mt-3 text-muted">Your clothes are safe. Try loading the page again.</p>
      <Button className="mt-6" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
