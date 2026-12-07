"use client";
import { ApplicationActionList } from "@sharadox/account-web-library/application-action-list";
import { ApplicationAddressList } from "@sharadox/account-web-library/application-address-list";
import { ApplicationLanguageList } from "@sharadox/account-web-library/application-language-list";
import { ApplicationIssuedPunishmentList } from "@sharadox/account-web-library/application-issued-punishment-list";
import { ApplicationPunishmentList } from "@sharadox/account-web-library/application-punishment-list";
import { ApplicationRoleList } from "@sharadox/account-web-library/application-role-list";
import { ApplicationRuleList } from "@sharadox/account-web-library/application-rule-list";
import { ApplicationSecretCard } from "@sharadox/account-web-library/application-secret-card";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import styles from "./index.module.scss";
import type { ApplicationDetailPanelProperties } from "@sharadox/account-web-library/application-detail/type";

/**
 * Everything one Application defines, one part under another: its Actions and their ways, its Roles (with what they
 * permit and prohibit, and the accounts given them), its Punishments (with the Roles they give), its Rules (with the
 * Punishments they carry), the Punishments it issued, its languages, its return addresses and its Secret. Each list
 * shows its first page and loads the next as its end scrolls near; the parts that choose from another list (a Role's
 * ways of Actions, a Punishment's Roles, a Rule's Punishments, the Rule broken) choose from what is loaded of it.
 *
 * @example
 * <ApplicationDetailPanel locale="en" application={application} words={words} {...applicationActions} />
 */
export function ApplicationDetailPanel({
  locale,
  application,
  words,
  readActionPage,
  readRolePage,
  readPunishmentPage,
  readRulePage,
  readIssuedPunishmentPage,
  readReturnAddressPage,
  ...actions
}: ApplicationDetailPanelProperties) {
  const applicationId = application.id;
  const part = { locale, words, application: { id: applicationId, identifier: application.identifier } };
  const byId = ({ id }: { id: string }) => id;
  const actionPages = usePagedList(application.actions, (cursor) => readActionPage({ applicationId, cursor }), byId);
  const rolePages = usePagedList(application.roles, (cursor) => readRolePage({ applicationId, cursor }), byId);
  const punishmentPages = usePagedList(
    application.punishments,
    (cursor) => readPunishmentPage({ applicationId, cursor }),
    byId,
  );
  const rulePages = usePagedList(application.rules, (cursor) => readRulePage({ applicationId, cursor }), byId);
  const issuedPages = usePagedList(
    application.issuedPunishments,
    (cursor) => readIssuedPunishmentPage({ applicationId, cursor }),
    ({ issuedPunishmentId }) => issuedPunishmentId,
  );
  const addressPages = usePagedList(
    application.returnAddresses,
    (cursor) => readReturnAddressPage({ applicationId, cursor }),
    (address) => address,
  );
  const actionItems = actionPages.items!;
  const roleItems = rolePages.items!;
  const punishmentItems = punishmentPages.items!;
  const ruleItems = rulePages.items!;
  return (
    <div className={styles.detail}>
      <ApplicationActionList
        {...part}
        actions={actionItems}
        more={actionPages}
        defineAction={actions.defineAction}
        deleteAction={actions.deleteAction}
      />
      <ApplicationRoleList
        {...part}
        roles={roleItems}
        actions={actionItems}
        more={rolePages}
        readRoleMemberPage={actions.readRoleMemberPage}
        createRole={actions.createRole}
        deleteRole={actions.deleteRole}
        setRoleAction={actions.setRoleAction}
        deleteRoleAction={actions.deleteRoleAction}
        addAccountRole={actions.addAccountRole}
        removeAccountRole={actions.removeAccountRole}
      />
      <ApplicationPunishmentList
        {...part}
        punishments={punishmentItems}
        roles={roleItems}
        more={punishmentPages}
        createPunishment={actions.createPunishment}
        deletePunishment={actions.deletePunishment}
        addPunishmentRole={actions.addPunishmentRole}
        removePunishmentRole={actions.removePunishmentRole}
      />
      <ApplicationRuleList
        {...part}
        rules={ruleItems}
        punishments={punishmentItems}
        more={rulePages}
        defineRule={actions.defineRule}
        deleteRule={actions.deleteRule}
      />
      <ApplicationIssuedPunishmentList
        {...part}
        punishments={issuedPages.items!}
        rules={ruleItems}
        more={issuedPages}
        issuePunishment={actions.issuePunishment}
        liftPunishment={actions.liftPunishment}
      />
      <ApplicationLanguageList {...part} languages={application.languages} setLanguages={actions.setLanguages} />
      <ApplicationAddressList
        {...part}
        returnAddresses={addressPages.items!}
        more={addressPages}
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
