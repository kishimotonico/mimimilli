import { useId, useRef, useState } from "react";
import type { ItemRef } from "@mimimilli/shared";
import Button from "../../../shared/ui/Button";
import Modal, { ModalFooter, ModalHeader } from "../../../shared/ui/dialog/Modal";
import TextInput from "../../../shared/ui/TextInput";
import type { AddToPlaylist } from "../model/useAddToPlaylist";

export const NEW_PLAYLIST_DEFAULT_NAME = "新しいプレイリスト";

/** 名前を聞いて、作って足す。画面は移らない */
export default function NewPlaylistDialog({
  refs,
  createAndAdd,
  onClose,
}: {
  refs: readonly ItemRef[];
  createAndAdd: AddToPlaylist["createAndAdd"];
  onClose: () => void;
}) {
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(NEW_PLAYLIST_DEFAULT_NAME);
  const [saving, setSaving] = useState(false);
  const trimmed = name.trim();

  const submit = async () => {
    if (trimmed === "" || saving) return;
    setSaving(true);
    const ok = await createAndAdd(trimmed, refs);
    if (ok) onClose();
    else setSaving(false);
  };

  return (
    <Modal
      size={360}
      labelledBy={titleId}
      onClose={onClose}
      canBackdropClose={() => !saving}
      initialFocusEl={() => {
        inputRef.current?.select();
        return inputRef.current;
      }}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <ModalHeader titleId={titleId} title="新しいプレイリスト" onClose={onClose} />
      <div className="px-[18px] pt-1 pb-4">
        <label htmlFor={inputId} className="mb-1.5 block text-label text-ink-1">
          名前
        </label>
        <TextInput
          ref={inputRef}
          id={inputId}
          surface={1}
          font="jp"
          value={name}
          disabled={saving}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <ModalFooter>
        <Button type="button" variant="quiet" size="md" disabled={saving} onClick={onClose}>
          キャンセル
        </Button>
        <Button type="submit" variant="primary" size="md" disabled={trimmed === "" || saving}>
          作成
        </Button>
      </ModalFooter>
    </Modal>
  );
}
