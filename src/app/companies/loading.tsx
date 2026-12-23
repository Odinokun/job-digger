import { Skeleton } from "@heroui/react";
import { getTranslations } from "next-intl/server";

/** Four cards - two grid rows, the first screen. */
const CARDS = 4;

/**
 * The Companies page placeholder while the server reads the companies. The
 * heading is real, the cards repeat the outline of
 * [`company-card.tsx`](./company-card.tsx): the name, a source, the footer with buttons.
 */
export default async function CompaniesLoading() {
  const t = await getTranslations("CompaniesPage");

  return (
    <div aria-busy="true">
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        {t("title")}
      </h1>
      <span className="sr-only" role="status">
        {t("loading")}
      </span>

      <div className="mt-4 flex gap-6 border-b py-2">
        <Skeleton className="h-4 w-24 rounded" />
        <Skeleton className="h-4 w-28 rounded" />
      </div>

      {/* The filters, the order and the search; sizes as in the components. */}
      <div className="mt-4 flex flex-wrap gap-2">
        <Skeleton className="h-9 min-w-32 flex-1 rounded md:h-8 md:w-36 md:flex-none" />
        <Skeleton className="h-9 min-w-44 flex-1 rounded md:h-8 md:w-48 md:flex-none" />
        <Skeleton className="h-9 w-full rounded md:ml-auto md:h-8 md:w-24" />
      </div>

      <ul className="mt-6 grid gap-4">
        {Array.from({ length: CARDS }, (_, card) => (
          <li key={card} className="flex flex-col gap-4 rounded-2xl border p-4">
            <Skeleton className="h-5 w-40 rounded" />
            <Skeleton className="h-4 w-full max-w-64 rounded" />
            {/* On a phone Check now and the icons take a line each. */}
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
              <Skeleton className="h-4 w-32 rounded" />
              <Skeleton className="h-9 w-24 rounded sm:hidden" />
              <Skeleton className="h-9 w-53 rounded sm:h-8 sm:w-36" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
