import type { LibraryQuery } from "@mimimilli/shared";
import type { ApplyResult } from "../../../../entities/library/ui/chipEditors/types";

/** フォームの行の部品が受け取るもの。値は下書きの検索条件の欄の値 */
export interface FormRowProps<K extends keyof LibraryQuery> {
  value: LibraryQuery[K];
  /** 欄の値を下書きへ書く。null で欄を外す。通らなければ理由 */
  onChange: (next: LibraryQuery[K]) => ApplyResult;
  disabled: boolean;
  /** 行の入力の下書きが通らないかを伝える（通らない間は「適用」を押せない） */
  onValidityChange: (valid: boolean) => void;
}
