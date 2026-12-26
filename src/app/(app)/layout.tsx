import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { AppProvider } from "@/components/app-provider";
import { TabBar } from "@/components/tab-bar";
import { Toaster } from "@/components/toaster";

/** Everything behind sign-in. The provider sits here so uploads carry on while the user moves between pages. */
export default function SignedInLayout({ children }: LayoutProps<"/">) {
  return (
    <AppProvider>
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-raised focus:px-4 focus:py-3"
      >
        Skip to content
      </a>
      <AppHeader />
      <main id="content" className="mx-auto w-full max-w-[1400px] px-4 sm:px-6 lg:px-10">
        {children}
      </main>
      {/* The path of an item page is only known per request, so this waits without holding up the page. */}
      <Suspense fallback={null}>
        <TabBar />
      </Suspense>
      <Toaster />
    </AppProvider>
  );
}
