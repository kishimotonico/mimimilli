import type { CSSProperties, ReactNode } from "react";
import { truncateTag } from "./truncateTag";
import WithTooltip from "./tooltip/WithTooltip";

interface TagTextProps {
  /** タグの文字列（`cv/霧島レイ`・パターンの `cv/*`）。prefix をラベルに置き換えず、そのまま書く */
  tag: string;
  /** prefix の色（CSS の色）。登録されていない・色が無い prefix は呼び出し側が undefined を渡し、`--ink-1` で描く */
  prefixColor?: string;
  /** 指定すると truncateTag で省く。省いたら title に全文を出す */
  maxChars?: number;
}

const PREFIX_FALLBACK_COLOR = "var(--ink-1)";

function parts(text: string, prefixed: boolean, prefixColor: string): ReactNode[] {
  const segments = text.split("/");
  const nodes: ReactNode[] = [];
  segments.forEach((segment, index) => {
    if (index > 0) {
      nodes.push(
        <i key={`s${index}`} className="mll-tt__sl">
          /
        </i>,
      );
    }
    const isLast = index === segments.length - 1;
    if (prefixed && index === 0) {
      const style: CSSProperties = { color: prefixColor };
      nodes.push(
        <span key={`p${index}`} className="mll-tt__pf" style={style}>
          {segment}
        </span>,
      );
    } else if (isLast && segment === "*" && index > 0) {
      nodes.push(
        <i key="star" className="mll-tt__star">
          *
        </i>,
      );
    } else if (segment === "…") {
      nodes.push(
        <i key={`e${index}`} className="mll-tt__el">
          …
        </i>,
      );
    } else if (segment !== "") {
      nodes.push(segment);
    }
  });
  return nodes;
}

/**
 * タグの文字列。prefix は prefix の色の通常の太さ、スラッシュは薄く前後に余白（CSS の margin だけで、文字列に空白は入れない。
 * 選んでコピーしてもタグの文字列そのまま）。パターン `cv/*` の `*` は薄い色で、ツールチップで意味を出す
 */
export default function TagText({ tag, prefixColor, maxChars }: TagTextProps) {
  const shown = maxChars === undefined ? tag : truncateTag(tag, maxChars);
  const prefixed = tag.includes("/") && !tag.startsWith("/");
  const body = (
    <span className="mll-tt" title={shown === tag ? undefined : tag}>
      {parts(shown, prefixed, prefixColor ?? PREFIX_FALLBACK_COLOR)}
    </span>
  );
  if (!tag.endsWith("/*")) return body;
  return <WithTooltip content={`${tag.slice(0, -1)} で始まるタグすべて`}>{body}</WithTooltip>;
}
