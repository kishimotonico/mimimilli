import { QUERY_FIELD_UI } from "../../queryFields";
import type { EditorProps } from "./types";

/** 条件式: 全文（conditionSentence）の読み取りだけ。説明の文は書かない */
export default function ExpressionViewer({ value }: EditorProps<"extra">) {
  return (
    <div className="mll-ce">
      <p className="mll-ce__sentence">{QUERY_FIELD_UI.extra.chipText(value)}</p>
    </div>
  );
}
