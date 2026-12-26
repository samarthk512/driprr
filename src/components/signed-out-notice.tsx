import { Notice } from "./notice";

export function SignedOutNotice() {
  return (
    <Notice
      tone="alarm"
      live="alert"
      title="You have been signed out"
      action={
        <a
          href="/sign-in"
          target="_blank"
          className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
        >
          Sign in, opens a new tab
        </a>
      }
    >
      Sign in, then come back to this tab. Your photos are still here and will carry on.
    </Notice>
  );
}
