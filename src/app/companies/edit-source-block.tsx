"use client";

import { PencilToSquare, TrashBin } from "@gravity-ui/icons";
import { Button, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

import { IconButton } from "@/app/components/icon-button";
import type { CompanySource } from "@/lib/companies/company-list";
import { knownAtsName } from "@/lib/companies/known-ats";

import { SourceFailure } from "./source-failure";

interface EditSourceBlockProps {
  source: CompanySource;
  platformLabel: string;
  /** The label as edited so far, sent with Save. */
  label: string;
  onLabelChange: (value: string) => void;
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
 * The label goes to Save whether the block is open or not: a closed block sends
 * it as a hidden field. A removed page sends no label, only its id.
 */
export function EditSourceBlock({
  source,
  platformLabel,
  label,
  onLabelChange,
  isOpen,
  onOpen,
  onDone,
  isRemoved,
  onRemove,
  onRestore,
}: EditSourceBlockProps) {
  const t = useTranslations("CompaniesPage.editCompany");
  const tShared = useTranslations("CompaniesPage");
  const platform = knownAtsName(source.url) ?? platformLabel;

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

  if (!isOpen) {
    return (
      <li className="flex items-start gap-3 rounded-lg border p-3">
        <div className="min-w-0 flex-1 text-sm">
          {heading}
          {address}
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
      </li>
    );
  }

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
