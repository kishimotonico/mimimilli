import type { ReactNode } from "react";
import { toSafeExternalUrlHref, type Work } from "@mimimilli/shared";
import { I } from "../../../../shared/ui/Icon";
import { cn } from "../../../../shared/lib/cn";
import { formatAddedDate, formatDlsiteSummary, formatLastPlayed } from "./workInfoFormat";

interface WorkInfoPanelProps {
  work: Work;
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
export function WorkInfoPanel({ work }: WorkInfoPanelProps) {
  const dlsite = formatDlsiteSummary(work.dlsite);
  return (
    <aside className="mle-prv__info">
      <div className="mle-sect">
        <span>情報</span>
        <div className="mle-sect__rule" />
      </div>
      <div className="mle-prv__fields">
        <InfoField label="関連URL">
          {work.urls.length > 0 ? (
            work.urls.map((entry) => {
              const href = toSafeExternalUrlHref(entry.url);
              return href ? (
                <a
                  key={entry.url}
                  className="mle-prv__link"
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  title={entry.url}
                >
                  <span>{entry.label}</span>
                  <I.ext size={10} />
                </a>
              ) : (
                <span key={entry.url} className="mle-prv__link is-plain">
                  <span>{entry.label}</span>
                </span>
              );
            })
          ) : (
            <span className="mle-prv__fld-none">なし</span>
          )}
        </InfoField>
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
