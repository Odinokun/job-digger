"use client";

import { Button, Modal, useOverlayState } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { WithTooltip } from "@/app/components/icon-button";
import { useActionFailedToast } from "@/app/components/use-action-failed-toast";
import type {
  CompaniesTab,
  CompanyListItem,
  CompanySource,
} from "@/lib/companies/company-list";
import type { OwnPagePreview } from "@/server/companies/own-page";

import { applyOwnPageRecipeAction, previewOwnPageAction } from "./actions";
import { OwnPageGroups } from "./own-page-groups";

interface OwnPageDialogProps {
  companyId: string;
  source: CompanySource;
  tab: CompaniesTab;
  /**
   * The recipe is saved: the company row for the tab (or `null`) and the start of
   * the first check - the same path as after Add company (the board's `addRow`).
   */
  onApplied: (company: CompanyListItem | null, companyId: string) => void;
}

/**
 * Read as list on the row of a page nothing can read (task 6.21): the dialog
 * loads the page and offers its groups of links, the most likely one selected.
 * The user confirms which links are vacancies, and the prefix of their addresses
 * becomes the page's recipe. A page that has a recipe changes it in Edit
 * (`edit-source-block.tsx`), and one marked "Link only" has no button until the
 * mark is taken off.
 */
export function OwnPageDialog({
  companyId,
  source,
  tab,
  onApplied,
}: OwnPageDialogProps) {
  const t = useTranslations("CompaniesPage.ownPage");
  const tCommon = useTranslations("Common");
  const showActionFailed = useActionFailedToast();
  const overlay = useOverlayState();
  const [preview, setPreview] = useState<OwnPagePreview | null>(null);
  const [prefix, setPrefix] = useState<string | null>(null);
  const [isLoading, startLoading] = useTransition();
  const [isSaving, startSaving] = useTransition();

  function openDialog() {
    setPreview(null);
    setPrefix(null);
    overlay.open();

    startLoading(async () => {
      const result = await previewOwnPageAction(source.id);

      if (!result.ok && result.problem !== "page-unavailable") {
        // The source is gone or a parser reads it now - the list is out of date.
        overlay.close();
        showActionFailed();
        return;
      }

      setPreview(result);
      setPrefix(result.ok ? (result.groups[0]?.prefix ?? null) : null);
    });
  }

  function apply() {
    if (prefix === null) return;

    startSaving(async () => {
      const result = await applyOwnPageRecipeAction(
        companyId,
        source.id,
        prefix,
        tab,
      );

      if (!result.ok) {
        showActionFailed();
        return;
      }

      overlay.close();
      onApplied(result.company, companyId);
    });
  }

  return (
    <>
      <Button size="sm" variant="tertiary" onPress={openDialog}>
        {t("open")}
      </Button>

      <Modal.Backdrop isOpen={overlay.isOpen} onOpenChange={overlay.setOpen}>
        <Modal.Container scroll="inside">
          <Modal.Dialog>
            <WithTooltip label={tCommon("close")}>
              <Modal.CloseTrigger aria-label={tCommon("close")} />
            </WithTooltip>
            <Modal.Header>
              <Modal.Heading>{t("title")}</Modal.Heading>
            </Modal.Header>

            <Modal.Body className="flex flex-col gap-4">
              <p className="font-mono text-sm break-all text-muted">
                {source.url}
              </p>
              <OwnPageGroups
                isLoading={isLoading}
                preview={preview}
                value={prefix}
                onChange={setPrefix}
              />
            </Modal.Body>

            <Modal.Footer>
              <Button variant="secondary" slot="close">
                {t("cancel")}
              </Button>
              <Button
                isDisabled={prefix === null}
                isPending={isSaving}
                onPress={apply}
              >
                {t("confirm")}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
