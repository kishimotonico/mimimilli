import type { ReactNode } from "react";
import type { Work } from "@mimimilli/shared";
import { cn } from "../../../../shared/lib/cn";
import type { WorkPageEditor } from "./useWorkPageEditor";
import { WorkUrlsField } from "./WorkUrlsField";
import { formatAddedDate, formatDlsiteSummary, formatLastPlayed } from "./workInfoFormat";

interface WorkInfoPanelProps {
  work: Work;
  /** 渡すと関連URLをその場で編集できる */
  editor?: Pick<WorkPageEditor, "urls" | "canEditSource" | "isSaving" | "saveUrl">;
}

function InfoField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mle-prv__fld">
      <div className="mle-prv__fld-label">{label}</div>
      <div className="mle-prv__fld-value">{children}</div>
    </div>
  );
}

/** 作品ページの情報欄。関連URL・DLsite・追加日・最後に再生を値だけで静かに見せる。 */
export function WorkInfoPanel({ work, editor }: WorkInfoPanelProps) {
  const dlsite = formatDlsiteSummary(work.dlsite);
  return (
    <aside className="mle-prv__info">
      <div className="mle-sect">
        <span>情報</span>
        <div className="mle-sect__rule" />
      </div>
      <div className="mle-prv__fields">
        <WorkUrlsField urls={editor?.urls ?? work.urls} editor={editor} />
        <InfoField label="DLsite">
          <span className={cn(dlsite.isValue ? "mle-prv__fld-mono" : "mle-prv__fld-none")}>
            {dlsite.text}
          </span>
        </InfoField>
        <InfoField label="追加日">
          <span className="mle-prv__fld-mono">{formatAddedDate(work.addedAt)}</span>
        </InfoField>
        <InfoField label="最後に再生">
          <span className="mle-prv__fld-mono">{formatLastPlayed(work.lastPlayedAt)}</span>
        </InfoField>
      </div>
    </aside>
  );
}
