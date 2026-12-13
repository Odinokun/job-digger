"use client";

import { Magnifier } from "@gravity-ui/icons";
import {
  Button,
  Checkbox,
  Modal,
  Spinner,
  useOverlayState,
} from "@heroui/react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { IconButton, WithTooltip } from "@/app/components/icon-button";
import { useActionFailedToast } from "@/app/components/use-action-failed-toast";
import type {
  CompaniesTab,
  CompanyListItem,
  CompanySource,
} from "@/lib/companies/company-list";
import { canAddFinding } from "@/lib/companies/findings";

import {
  addFoundPagesAction,
  checkCompanyNowAction,
  findPagesAction,
} from "./actions";
import { FoundPages } from "./found-pages";
import type { FoundPage } from "./form-state";
import { URL_ERROR_KEYS } from "./url-errors";

interface FindPagesDialogProps {
  company: CompanyListItem;
  tab: CompaniesTab;
  platformLabels: Record<CompanySource["platform"], string>;
  /** The saved row, or `null` if the company no longer belongs to the tab. */
  onSaved: (companyId: string, saved: CompanyListItem | null) => void;
}

/**
 * Find pages for an existing company - on every card (task 5.14, on every card
 * since task find-pages-on-every-card). The same search and findings list as in
 * the Add company modal, but by the company's own site and name, so the search
 * starts right when it opens. The company's own pages are not offered.
 *
 * After Save the company is checked at once: a Not tracked company moves to
 * Tracked and leaves its list, so the first check runs without the Check now
 * button - the same as after Add company from the Not tracked tab (5.09).
 */
export function FindPagesDialog({
  company,
  tab,
  platformLabels,
  onSaved,
}: FindPagesDialogProps) {
  const t = useTranslations("CompaniesPage.findPages");
  const tShared = useTranslations("CompaniesPage");
  const tUrlError = useTranslations("CompaniesPage.urlErrors");
  const tCommon = useTranslations("Common");
  const showActionFailed = useActionFailedToast();
  const overlay = useOverlayState();
  const [findings, setFindings] = useState<FoundPage[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isFinding, startFinding] = useTransition();
  const [isSaving, startSaving] = useTransition();

  /** Opening resets the previous search and starts a new one. */
  function openDialog() {
    setFindings(null);
    setSelected([]);
    setError(null);
    overlay.open();

    startFinding(async () => {
      const result = await findPagesAction(
        company.url,
        company.name,
        company.id,
      );

      if (result.ok) {
        setFindings(result.findings);
      } else if (result.problem === "company-url") {
        setError(tUrlError(URL_ERROR_KEYS[result.reason]));
      } else {
        showActionFailed();
      }
    });
  }

  function toggle(url: string, isSelected: boolean) {
    setSelected((previous) =>
      isSelected
        ? [...previous, url]
        : previous.filter((picked) => picked !== url),
    );
  }

  function save() {
    setError(null);
    startSaving(async () => {
      const state = await addFoundPagesAction(company.id, selected, tab);

      if (state.status === "added") {
        onSaved(company.id, state.company);
        overlay.close();
        void checkCompanyNowAction(company.id, tab).then((result) => {
          if (!result.ok && result.reason !== "check-running") {
            showActionFailed();
          }
        });
        return;
      }

      if (state.status === "failed-unexpectedly") {
        showActionFailed();
        return;
      }

      const failure = state.result;
      // Between the search and Save the page may have been added to another
      // company or to this one: the refusals are the same as in the Add and Edit modals.
      setError(
        failure.problem === "source-taken"
          ? tShared("sourceTaken", { name: failure.company.name })
          : failure.problem === "source-duplicate"
            ? tShared("sourceDuplicate")
            : failure.problem === "source-url"
              ? tUrlError(URL_ERROR_KEYS[failure.reason])
              : tShared("editCompany.errors.notFound"),
      );
    });
  }

  return (
    <>
      {/* A magnifier, not words: the card's action row already holds Check
          now and three icons (task find-pages-on-every-card, variant A). */}
      <IconButton
        size="sm"
        variant="secondary"
        label={t("open")}
        onPress={openDialog}
      >
        <Magnifier />
      </IconButton>

      <Modal.Backdrop isOpen={overlay.isOpen} onOpenChange={overlay.setOpen}>
        <Modal.Container scroll="inside">
          <Modal.Dialog>
            <WithTooltip label={tCommon("close")}>
              <Modal.CloseTrigger aria-label={tCommon("close")} />
            </WithTooltip>
            <Modal.Header>
              <Modal.Heading>
                {t("title", { name: company.name })}
              </Modal.Heading>
            </Modal.Header>

            <Modal.Body className="flex flex-col gap-4">
              {/* The search reads other sites with politeness pauses - that takes seconds. */}
              {isFinding ? (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Spinner color="current" size="sm" />
                  {t("searching")}
                </p>
              ) : findings === null ? null : findings.length === 0 ? (
                // The company's own pages are left out of the findings, so an
                // empty list means nothing new. The Add modal's "paste it
                // below" does not fit here: a page is added by hand in Edit.
                <p className="text-sm text-muted">{t("nothingNew")}</p>
              ) : (
                <FoundPages
                  findings={findings}
                  // A checkbox named by the address it chooses: the finding
                  // text is beside it, not inside a label (task 6.15 keeps
                  // the address selectable and openable). The input itself
                  // lives in `Checkbox.Content`: without it HeroUI draws the
                  // box, but there is nothing to tick.
                  action={(finding) => (
                    <Checkbox
                      aria-label={t("choose", { url: finding.url })}
                      isSelected={selected.includes(finding.url)}
                      isDisabled={!canAddFinding(finding)}
                      onChange={(isSelected) => toggle(finding.url, isSelected)}
                    >
                      <Checkbox.Content>
                        <Checkbox.Control>
                          <Checkbox.Indicator />
                        </Checkbox.Control>
                      </Checkbox.Content>
                    </Checkbox>
                  )}
                  platformLabels={platformLabels}
                />
              )}
              {error === null ? null : (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
            </Modal.Body>

            <Modal.Footer>
              <Button variant="secondary" slot="close">
                {t("cancel")}
              </Button>
              <Button
                isDisabled={selected.length === 0}
                isPending={isSaving}
                onPress={save}
              >
                {t("save")}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
