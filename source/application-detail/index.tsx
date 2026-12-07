"use client";
import { ApplicationActionList } from "@sharadox/account-web-library/application-action-list";
import { ApplicationAddressList } from "@sharadox/account-web-library/application-address-list";
import { ApplicationLanguageList } from "@sharadox/account-web-library/application-language-list";
import { ApplicationIssuedPunishmentList } from "@sharadox/account-web-library/application-issued-punishment-list";
import { ApplicationPunishmentList } from "@sharadox/account-web-library/application-punishment-list";
import { ApplicationRoleList } from "@sharadox/account-web-library/application-role-list";
import { ApplicationRuleList } from "@sharadox/account-web-library/application-rule-list";
import { ApplicationSecretCard } from "@sharadox/account-web-library/application-secret-card";
import styles from "./index.module.scss";
import type { ApplicationDetailPanelProperties } from "@sharadox/account-web-library/application-detail/type";

/**
 * Everything one Application defines, one part under another: its Actions and their ways, its Roles (with what they
 * permit and prohibit, and the accounts given them), its Punishments (with the Roles they give), its Rules (with the
 * Punishments they carry), the Punishments it issued, its languages, its return addresses and its Secret.
 *
 * @example
 * <ApplicationDetailPanel locale="en" application={application} words={words} {...applicationActions} />
 */
export function ApplicationDetailPanel({ locale, application, words, ...actions }: ApplicationDetailPanelProperties) {
  const part = { locale, words, application: { id: application.id, identifier: application.identifier } };
  return (
    <div className={styles.detail}>
      <ApplicationActionList
        {...part}
        actions={application.actions}
        defineAction={actions.defineAction}
        deleteAction={actions.deleteAction}
      />
      <ApplicationRoleList
        {...part}
        roles={application.roles}
        actions={application.actions}
        createRole={actions.createRole}
        deleteRole={actions.deleteRole}
        setRoleAction={actions.setRoleAction}
        deleteRoleAction={actions.deleteRoleAction}
        addAccountRole={actions.addAccountRole}
        removeAccountRole={actions.removeAccountRole}
      />
      <ApplicationPunishmentList
        {...part}
        punishments={application.punishments}
        roles={application.roles}
        createPunishment={actions.createPunishment}
        deletePunishment={actions.deletePunishment}
        addPunishmentRole={actions.addPunishmentRole}
        removePunishmentRole={actions.removePunishmentRole}
      />
      <ApplicationRuleList
        {...part}
        rules={application.rules}
        punishments={application.punishments}
        defineRule={actions.defineRule}
        deleteRule={actions.deleteRule}
      />
      <ApplicationIssuedPunishmentList
        {...part}
        punishments={application.issuedPunishments}
        rules={application.rules}
        issuePunishment={actions.issuePunishment}
        liftPunishment={actions.liftPunishment}
      />
      <ApplicationLanguageList {...part} languages={application.languages} setLanguages={actions.setLanguages} />
      <ApplicationAddressList
        {...part}
        returnAddresses={application.returnAddresses}
        addReturnAddress={actions.addReturnAddress}
        removeReturnAddress={actions.removeReturnAddress}
      />
      <ApplicationSecretCard
        {...part}
        hasSecret={application.hasSecret}
        createSecret={actions.createSecret}
        removeSecret={actions.removeSecret}
      />
    </div>
  );
}
