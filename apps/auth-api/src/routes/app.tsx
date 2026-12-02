import { createFileRoute, redirect } from "@tanstack/solid-router";

// The browser client was removed. Links, sign-in returns and billing returns still name `/app`, so the
// path stays and sends the user to the desktop download.
export const Route = createFileRoute("/app")({
  loader: () => {
    throw redirect({ to: "/download", statusCode: 307 });
  },
});
