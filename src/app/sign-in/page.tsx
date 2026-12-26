import type { Metadata } from "next";
import { Suspense } from "react";
import { HangerRail } from "@/components/hanger-rail";
import { SignInForm } from "@/components/sign-in-form";
import { APP_NAME } from "@/lib/ui/app-name";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="grid min-h-dvh grid-rows-[minmax(11rem,1fr)_auto] lg:grid-cols-2 lg:grid-rows-1">
      <div className="flex flex-col overflow-hidden bg-ground text-ground-ink dark:bg-raised dark:text-control">
        <HangerRail className="mt-[14vh] lg:mt-[26vh]" />
      </div>
      <div className="flex flex-col justify-center px-6 pt-8 pb-10 sm:px-12 lg:px-20">
        <div className="mx-auto w-full max-w-sm lg:mx-0">
          <h1 className="type-wide text-[2.5rem] sm:text-5xl">{APP_NAME}</h1>
          <p className="mt-3 text-muted">Your own clothes, photographed, tagged and easy to find.</p>
          <Suspense fallback={<div className="h-64" />}>
            <SignInForm />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
