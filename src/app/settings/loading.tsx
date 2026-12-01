import { Skeleton } from "@heroui/react";
import { getTranslations } from "next-intl/server";

const CONTROL = "h-10 w-64 max-w-full rounded md:h-9";
const HINT = "h-5 w-full max-w-md rounded";

/**
 * The outline of each section, with the heights of the real controls: the headings
 * below must not move when the page arrives.
 */
const SECTIONS = [
  { name: "appearance", blocks: [CONTROL, HINT] },
  { name: "language", blocks: [CONTROL] },
  // On a phone the hint takes three lines.
  {
    name: "autoCheck",
    blocks: [CONTROL, "h-15 w-full max-w-2xl rounded md:h-5"],
  },
  // Three checkboxes and a button.
  { name: "export", blocks: ["h-32 w-48 rounded md:h-31"] },
  { name: "import", blocks: [CONTROL, HINT] },
] as const;

/**
 * The Settings page placeholder while the server reads the settings. Without it Next
 * takes the nearest one up the tree - the Jobs placeholder, with the Jobs heading. The
 * headings are real, the controls are placeholders.
 */
export default async function SettingsLoading() {
  const t = await getTranslations("SettingsPage");

  return (
    <div aria-busy="true">
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        {t("title")}
      </h1>
      <span className="sr-only" role="status">
        {t("loading")}
      </span>

      {SECTIONS.map(({ name, blocks }) => (
        <div key={name} className="mt-8 flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold tracking-tight">
            {t(`${name}.title`)}
          </h2>
          <div className="flex flex-col gap-2">
            {blocks.map((block) => (
              <Skeleton key={block} className={block} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
