import { Button } from "@heroui/react";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { getViewer } from "@/app/viewer";

const ERRORS = ["denied", "failed"] as const;

/**
 * The only page open without a session on Vercel (src/server/auth/README.md).
 * Locally sign-in is off, and the page does not exist.
 */
export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in">) {
  const viewer = await getViewer();
  if (!viewer.signInOn) notFound();
  if (viewer.user) redirect("/");

  const t = await getTranslations("SignInPage");
  const { error } = await searchParams;
  const reason = ERRORS.find((value) => value === error);

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-4 py-16">
      {/* "Job Digger" is the product name and is not translated. */}
      <p className="font-brand text-2xl font-semibold">Job Digger</p>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        {t("title")}
      </h1>
      <p className="text-muted">{t("description")}</p>
      {reason && (
        <p role="alert" className="text-danger">
          {t(`errors.${reason}`)}
        </p>
      )}
      {/* A GET form, not a client navigation: /auth/google is a route that
          answers with a redirect to Google. */}
      <form action="/auth/google" method="get">
        <Button type="submit" variant="primary" className="w-full">
          {t("google")}
        </Button>
      </form>
    </div>
  );
}
