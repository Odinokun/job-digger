"use client";

import { PencilToSquare, TrashBin } from "@gravity-ui/icons";
import { Button, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { IconButton } from "@/app/components/icon-button";
import { useActionFailedToast } from "@/app/components/use-action-failed-toast";
import type { CompanySource } from "@/lib/companies/company-list";
import { knownAtsName } from "@/lib/companies/known-ats";
import type { OwnPagePreview } from "@/server/companies/own-page";

import { previewOwnPageAction } from "./actions";
import { OwnPageGroups } from "./own-page-groups";
import { SourceFailure } from "./source-failure";

interface EditSourceBlockProps {
  source: CompanySource;
  platformLabel: string;
  /** The label as edited so far, sent with Save. */
  label: string;
  onLabelChange: (value: string) => void;
  /**
   * The list an own page should be read by after Save (the address prefix), or
   * `null` while it stays as it is.
   */
  list: string | null;
  onListChange: (prefix: string | null) => void;
  isOpen: boolean;
  onOpen: () => void;
  onDone: () => void;
  isRemoved: boolean;
  onRemove: () => void;
  onRestore: () => void;
}

/**
 * One existing career page in the Edit modal (task edit-dialog-read-mode).
 *
 * It reads like the company card: platform, label, the failure of the last
 * check and the full address. The pencil opens it for editing: the label field,
 * Remove page and Done. A removed page stays in the list, struck through, with
 * Undo: nothing is deleted until Save.
 *
 * An own page also has Change list here, in case the site was redone or the
 * wrong links were confirmed (task change-list-placement). On the card the
 * button stood on every page that works, as if something had to be done.
 *
 * The label and a changed list go to Save whether the block is open or not: a
 * closed block sends them as hidden fields. A removed page sends only its id.
 */
export function EditSourceBlock({
  source,
  platformLabel,
  label,
  onLabelChange,
  list,
  onListChange,
  isOpen,
  onOpen,
  onDone,
  isRemoved,
  onRemove,
  onRestore,
}: EditSourceBlockProps) {
  const t = useTranslations("CompaniesPage.editCompany");
  const tOwnPage = useTranslations("CompaniesPage.ownPage");
  const tShared = useTranslations("CompaniesPage");
  const showActionFailed = useActionFailedToast();
  // The block stays mounted when it closes, so a page is read once per window.
  const [preview, setPreview] = useState<OwnPagePreview | null>(null);
  const [isLoading, startLoading] = useTransition();
  const listChoice = useRef<HTMLDivElement>(null);
  const platform = knownAtsName(source.url) ?? platformLabel;
  const currentList = preview?.ok ? preview.current : null;

  function loadLists() {
    // The button gives way to the lists. Without a new place for its focus,
    // React Aria would send it to the top of the window.
    listChoice.current?.focus();

    startLoading(async () => {
      const result = await previewOwnPageAction(source.id);

      if (!result.ok && result.problem !== "page-unavailable") {
        // The source is gone or a parser reads it now - the list is out of date.
        showActionFailed();
        return;
      }

      setPreview(result);
    });
  }

  if (isRemoved) {
    return (
      <li className="flex items-center gap-3 rounded-lg border border-dashed p-3">
        <div className="min-w-0 flex-1 text-sm text-muted">
          <p className="break-all line-through">
            {platform} · {source.url}
          </p>
          <p className="text-hint">{t("removedNote")}</p>
        </div>
        <Button size="sm" variant="ghost" type="button" onPress={onRestore}>
          {t("undo")}
        </Button>
        {/* The Server Action reads all `removeSourceIds` together. */}
        <input type="hidden" name="removeSourceIds" value={source.id} />
      </li>
    );
  }

  // The platform and the full address: on the card the address is truncated,
  // and Edit is the only place where it is visible in full.
  const heading = (
    <p className="flex flex-wrap items-baseline gap-x-2">
      <span className="font-medium">{platform}</span>
      {isOpen || label.trim() === "" ? null : <span>{label}</span>}
      {/* The failure next to the platform, as on the card (task
          source-error-visible). */}
      <SourceFailure source={source} />
    </p>
  );
  const address = <p className="break-all text-muted">{source.url}</p>;
  // Only a changed list: Save checks the company by it at once.
  const listField =
    list === null ? null : (
      <input type="hidden" name={`sourceList.${source.id}`} value={list} />
    );

  if (!isOpen) {
    return (
      <li className="flex items-start gap-3 rounded-lg border p-3">
        <div className="min-w-0 flex-1 text-sm">
          {heading}
          {address}
          {list === null ? null : (
            <p className="mt-1 text-hint text-muted">{t("listNote")}</p>
          )}
        </div>
        <IconButton
          size="sm"
          variant="tertiary"
          label={t("editSource")}
          type="button"
          onPress={onOpen}
        >
          <PencilToSquare />
        </IconButton>
        <input type="hidden" name={`sourceLabel.${source.id}`} value={label} />
        {listField}
      </li>
    );
  }

  const canChoose = preview?.ok === true && preview.groups.length > 0;

  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-surface-secondary p-3">
      <div className="text-sm">
        {heading}
        {address}
      </div>
      {/* The label is how the user tells sources of one site apart: three
          mozilla.org filters look the same otherwise. A visible field label,
          not a placeholder (audit A4, A5). */}
      <TextField
        autoFocus
        fullWidth
        name={`sourceLabel.${source.id}`}
        value={label}
        onChange={onLabelChange}
      >
        <Label>{tShared("sourceLabel")}</Label>
        <Input />
      </TextField>
      {source.platform === "own_page" ? (
        <div
          ref={listChoice}
          role="group"
          aria-label={tOwnPage("change")}
          tabIndex={-1}
          className="flex flex-col items-start gap-2"
        >
          {/* The button stays next to "could not be loaded": it tries again. */}
          {isLoading || canChoose ? null : (
            <Button
              size="sm"
              variant="secondary"
              type="button"
              onPress={loadLists}
            >
              {tOwnPage("change")}
            </Button>
          )}
          {/* The list read now is selected, not the likely one: otherwise Save
              would change it for a person who only looked. */}
          <OwnPageGroups
            isLoading={isLoading}
            preview={preview}
            value={list ?? currentList}
            onChange={(prefix) =>
              onListChange(prefix === currentList ? null : prefix)
            }
          />
          {listField}
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        {/* Removing is a dangerous action, so the button is red. It only marks
            the page: Save applies it, and Undo is there until then.
            `--button-fg` is overridden through the variable: `text-danger`
            alone would lose to `color: var(--button-fg)` from the base class. */}
        <Button
          size="sm"
          variant="ghost"
          type="button"
          className="[--button-fg:var(--color-danger)]"
          onPress={onRemove}
        >
          <TrashBin />
          {t("removePage")}
        </Button>
        <Button size="sm" variant="secondary" type="button" onPress={onDone}>
          {t("done")}
        </Button>
      </div>
    </li>
  );
}
