"use client";
import { useMemo } from "react";
import { EditablePanel as InterfaceEditablePanel } from "@sharadox/interface-web-library/editable-field";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { EditablePanelProperties } from "@sharadox/account-web-library/editable-field/type";

/**
 * Data shown read-only with an Edit button; editing shows its fields with Save and Cancel (interface-web-library's
 * `EditablePanel`), in the account system's words, its Edit button disabled up front, with why, when the account may
 * not do `way`.
 *
 * @example
 * <EditablePanel locale="en" label="Name" view={name} preview={(form) => form.get("name")} fields={…} onSave={save} />
 */
export function EditablePanel({ locale, way, ...panel }: EditablePanelProperties) {
  const words = useMemo(() => {
    const { edit, save, cancel, saving, saved } = ACCOUNT_WORDS.common;
    return {
      edit: say(edit, locale),
      save: say(save, locale),
      cancel: say(cancel, locale),
      saving: say(saving, locale),
      saved: say(saved, locale),
    };
  }, [locale]);
  return (
    <InterfaceEditablePanel {...panel} words={words} editButton={(button) => <WayButton {...button} way={way} />} />
  );
}
