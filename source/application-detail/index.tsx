"use client";
import { ApplicationActionList } from "@sharadox/account-web-library/application-action-list";
import { ApplicationAddressList } from "@sharadox/account-web-library/application-address-list";
import { ApplicationLanguageList } from "@sharadox/account-web-library/application-language-list";
import { ApplicationPunishmentList } from "@sharadox/account-web-library/application-punishment-list";
import { ApplicationAuthorizationGroupList } from "@sharadox/account-web-library/application-authorization-group-list";
import { ApplicationRuleList } from "@sharadox/account-web-library/application-rule-list";
import { ApplicationSecretCard } from "@sharadox/account-web-library/application-secret-card";
import styles from "./index.module.scss";
import type { ApplicationDetailPanelProperties } from "@sharadox/account-web-library/application-detail/type";

/**
 * Everything one Application defines, one part under another: its Actions, its Authorization Groups (with the Actions
 * they grant and their members), its Rules and their Punishments, the Punishments it issued, its languages, its
 * return addresses and its Secret.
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
      <ApplicationAuthorizationGroupList
        {...part}
        authorizationGroups={application.authorizationGroups}
        actions={application.actions}
        createAuthorizationGroup={actions.createAuthorizationGroup}
        deleteAuthorizationGroup={actions.deleteAuthorizationGroup}
        grantAction={actions.grantAction}
        revokeAction={actions.revokeAction}
        addMember={actions.addMember}
        removeMember={actions.removeMember}
      />
      <ApplicationRuleList
        {...part}
        rules={application.rules}
        defineRule={actions.defineRule}
        deleteRule={actions.deleteRule}
      />
      <ApplicationPunishmentList
        {...part}
        punishments={application.punishments}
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
