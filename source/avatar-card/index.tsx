"use client";
import { Suspense, use, useRef, useState, type ChangeEvent } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { AccountAvatar } from "@sharadox/account-web-library/account-avatar";
import { setAvatarPreview } from "@sharadox/account-web-library/avatar-preview";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { AvatarCardProperties } from "@sharadox/account-web-library/avatar-card/type";

/** The image types an Avatar may be (what `checkUpload` accepts). */
const ACCEPTED_TYPES = "image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml";

/** How big the Avatar shows on its card. */
const SIZE = 96;

type Loaded = Awaited<AvatarCardProperties["account"]>;

/** The card, with the account's Avatar or (still on its way) a round skeleton and disabled buttons. */
function AvatarView({
  locale,
  account,
  changeAvatar,
  removeAvatar,
}: Omit<AvatarCardProperties, "account"> & { account?: Loaded }) {
  const run = useScreenAction(locale);
  const input = useRef<HTMLInputElement>(null);
  // The Avatar shown before the page has it (a chosen picture, or none once removed), while `over` is still the
  // account given.
  const [shown, setShown] = useState<{ url: string | null; over: Loaded | undefined } | null>(null);
  const [pending, setPending] = useState<"uploading" | "removing" | null>(null);
  const words = ACCOUNT_WORDS.profile;
  const url = shown && Object.is(shown.over, account) ? shown.url : (account?.avatarUrl ?? null);

  const change = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const chosen = URL.createObjectURL(file);
    const form = new FormData();
    form.set("avatar", file);
    // Shown at once here and wherever the account's Avatar is (the bar, its menu), all crossfading together.
    setShown({ url: chosen, over: account });
    setAvatarPreview({ url: chosen, over: account?.avatarUrl ?? null });
    setPending("uploading");
    const changed = await run(() => changeAvatar(form), ACCOUNT_WORDS.common.saved);
    setPending(null);
    if (!changed) {
      setShown(null);
      setAvatarPreview(null);
      URL.revokeObjectURL(chosen);
    }
  };

  const remove = async () => {
    setShown({ url: null, over: account });
    setAvatarPreview({ url: null, over: account!.avatarUrl });
    setPending("removing");
    if (!(await run(removeAvatar, ACCOUNT_WORDS.common.removed))) {
      setShown(null);
      setAvatarPreview(null);
    }
    setPending(null);
  };

  return (
    <Card
      description={say(words.avatarText, locale)}
      action={
        <div className={styles.buttons}>
          <input
            ref={input}
            type="file"
            accept={ACCEPTED_TYPES}
            hidden
            aria-label={say(words.chooseAvatar, locale)}
            onChange={(event) => void change(event)}
          />
          <WayButton
            way={{ action: "avatar", way: "write" }}
            look="secondary"
            icon="plus"
            disabled={!account || pending !== null}
            onClick={() => input.current!.click()}
          >
            {say(words.chooseAvatar, locale)}
          </WayButton>
          {url && (
            <WayButton
              way={{ action: "avatar", way: "delete" }}
              look="secondary"
              icon="trash"
              disabled={pending !== null}
              onClick={() => void remove()}
            >
              {say(words.removeAvatar, locale)}
            </WayButton>
          )}
        </div>
      }
    >
      <div className={styles.avatar}>
        {account ? (
          <AccountAvatar name={account.name} avatarUrl={url} size={SIZE} />
        ) : (
          <SkeletonValue circle={SIZE} label={say(ACCOUNT_WORDS.common.loading, locale)} />
        )}
        {pending && (
          <PendingMark label={say(pending === "uploading" ? words.uploading : ACCOUNT_WORDS.common.removing, locale)} />
        )}
      </div>
    </Card>
  );
}

/** The card once the account is there. */
function LoadedAvatar({ account, ...properties }: AvatarCardProperties) {
  return <AvatarView {...properties} account={use(account)} />;
}

/**
 * The account's Avatar: any image type, shown in its own format (SVG included), with Upload Avatar and, when there is
 * one, Remove Avatar. A chosen picture shows at once with a loader, here and wherever the account's Avatar is (every
 * `AccountAvatar` with `preview`: the bar, its menu), crossfading everywhere at the same moment, and goes back if the
 * server refuses it (the reason in a communication); removing works the same way.
 *
 * @example
 * <AvatarCard locale="en" account={readAvatar()} changeAvatar={changeAvatar} removeAvatar={removeAvatar} />
 */
export function AvatarCard(properties: AvatarCardProperties) {
  return (
    <Suspense fallback={<AvatarView {...properties} account={undefined} />}>
      <LoadedAvatar {...properties} />
    </Suspense>
  );
}
