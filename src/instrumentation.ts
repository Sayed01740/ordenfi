import type { Instrumentation } from "next";

/** Next.js calls this for every server error that no route handled itself. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { saveServerError } = await import("@/lib/error-store");
  await saveServerError(context.routePath, error, request.path.split("?")[0]);
};
