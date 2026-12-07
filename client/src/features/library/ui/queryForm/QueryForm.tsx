import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  tryNormalizeQuery,
  type GroupBy,
  type LibraryQuery,
  type TagPrefix,
  type TagTerm,
} from "@mimimilli/shared";
import { queryChips, removeChip } from "../../../../entities/library/queryChips";
import {
  placeTagTerm,
  replaceTagTerm,
  type TagSide,
} from "../../../../entities/library/model/queryEdits";
import { tagPrefixTextColor } from "../../../../entities/work/tagPrefixColor";
import { I } from "../../../../shared/ui/Icon";
import TagText from "../../../../shared/ui/TagText";
import { FORM_ROW_LABELS, QUERY_FORM_ROWS, type FormRowField } from "./queryFormRows";
import AddTagButton from "../AddTagButton";
import TagChip from "../TagChip";
import type { ApplyResult } from "../../../../entities/library/ui/chipEditors/types";
import type { FormRowProps } from "./types";

export interface FormSelectedValue {
  groupBy: GroupBy;
  /** 値札に出すタグの文字列（追加年なら null） */
  tag: string | null;
  /** 追加年の「2024年」 */
  yearText: string | null;
}

interface QueryFormProps {
  /** 下書きの検索条件。いつも正規形 */
  query: LibraryQuery;
  onQueryChange: (next: LibraryQuery) => void;
  /** 保存と違う項を見分ける・タグの候補を数える母集団の定義 */
  savedQuery: LibraryQuery;
  tagPrefixes: TagPrefix[];
  /** タグの候補を数える母集団の、選んだ値 */
  group: { by: GroupBy; value: string } | null;
  /** 値を選んでいるときだけ、読み取りの行（値札）を出す */
  selectedValue?: FormSelectedValue;
  disabled?: boolean;
  /** どれかの行の下書きが通らないとき false（「適用」を押せなくする） */
  onValidityChange: (valid: boolean) => void;
  /** 上（名前など）・下（グループ分け・ソートなど）に足す行 */
  header?: ReactNode;
  footer?: ReactNode;
}

const ROW_ORDER: FormRowField[] = [
  "keyword",
  "added",
  "lastPlayed",
  "duration",
  "bookmarked",
  "error",
];

/**
 * 条件のフォーム（条件のモーダルと、保存・編集のダイアログが使う）。全種類の行をいつも並べる。
 * 値は下書きの検索条件にだけ書き（route には触らない）、書くたびに shared の正規化を通す。通らない値は書かない
 */
export default function QueryForm({
  query,
  onQueryChange,
  savedQuery,
  tagPrefixes,
  group,
  selectedValue,
  disabled = false,
  onValidityChange,
  header,
  footer,
}: QueryFormProps) {
  const queryRef = useRef(query);
  queryRef.current = query;
  const [invalidRows, setInvalidRows] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => onValidityChange(invalidRows.size === 0), [invalidRows, onValidityChange]);

  const setField = useCallback(
    (field: keyof LibraryQuery, value: unknown): ApplyResult => {
      const result = tryNormalizeQuery({ ...queryRef.current, [field]: value } as LibraryQuery);
      if (!result.ok) return { ok: false, message: result.message };
      queryRef.current = result.query;
      onQueryChange(result.query);
      return { ok: true };
    },
    [onQueryChange],
  );

  const setTags = (result: ReturnType<typeof tryNormalizeQuery>): ApplyResult => {
    if (!result.ok) return { ok: false, message: result.message };
    queryRef.current = result.query;
    onQueryChange(result.query);
    return { ok: true };
  };

  const tagChips = queryChips(query).filter(
    (chip): chip is typeof chip & { field: "tags" } => chip.field === "tags",
  );
  const placed = new Set([
    ...query.tags.all.map((term) => `all:${termKeyOf(term)}`),
    ...query.tags.none.map((term) => `none:${termKeyOf(term)}`),
  ]);

  return (
    <div className="mll-qf">
      {header}
      {selectedValue && (
        <Row label="選んだ値">
          <span className="mll-qf__selected">
            {selectedValue.tag !== null ? (
              <TagText
                tag={selectedValue.tag}
                prefixColor={tagPrefixTextColor(selectedValue.tag, tagPrefixes)}
              />
            ) : (
              selectedValue.yearText
            )}
          </span>
        </Row>
      )}
      {ROW_ORDER.slice(0, 1).map((field) => (
        <FieldRow
          key={field}
          field={field}
          query={query}
          disabled={disabled}
          setField={setField}
          setInvalid={(id, invalid) => setInvalidRows((current) => toggled(current, id, invalid))}
        />
      ))}
      <Row label={FORM_ROW_LABELS.tags}>
        <div className="mll-qf__tags">
          {tagChips.map((chip) => (
            <TagChip
              key={`${chip.side}:${termKeyOf(query.tags[chip.side][chip.index]!)}`}
              chip={chip}
              term={query.tags[chip.side][chip.index]!}
              side={chip.side}
              modified={false}
              tagPrefixes={tagPrefixes}
              query={query}
              definition={savedQuery}
              onRemove={() => onQueryChange(removeChip(query, chip))}
              onReplace={(from, to) =>
                setTags(tryNormalizeQuery(replaceTagTermQuery(query, from, to)))
              }
            />
          ))}
          <AddTagButton
            tagPrefixes={tagPrefixes}
            scope={{ query, definition: savedQuery, group }}
            placed={placed}
            known={[...query.tags.all, ...query.tags.none]}
            onPlace={(term, side) => setTags(placeTagTerm(query, term, side))}
          />
        </div>
      </Row>
      {ROW_ORDER.slice(1).map((field) => (
        <FieldRow
          key={field}
          field={field}
          query={query}
          disabled={disabled}
          setField={setField}
          setInvalid={(id, invalid) => setInvalidRows((current) => toggled(current, id, invalid))}
        />
      ))}
      {query.extra !== null && (
        <FieldRow
          field="extra"
          query={query}
          disabled={disabled}
          setField={setField}
          setInvalid={() => {}}
        />
      )}
      {footer}
    </div>
  );
}

function replaceTagTermQuery(
  query: LibraryQuery,
  from: { side: TagSide; term: TagTerm },
  to: TagTerm,
): LibraryQuery {
  const result = replaceTagTerm(query, from, to);
  return result.ok ? result.query : query;
}

const termKeyOf = (term: TagTerm): string =>
  term.kind === "tag" ? `tag:${term.tag}` : `under:${term.path}`;

function toggled(current: ReadonlySet<string>, id: string, invalid: boolean): ReadonlySet<string> {
  if (current.has(id) === invalid) return current;
  const next = new Set(current);
  if (invalid) next.add(id);
  else next.delete(id);
  return next;
}

/** 行の枠: 見出し・操作・右端の ×（値のある行）。3つの列の幅は固定で、どの行も同じ列から始まる */
function Row({
  label,
  children,
  clear,
}: {
  label: string;
  children: ReactNode;
  clear?: ReactNode;
}) {
  return (
    <div className="mll-qf__row">
      <span className="mll-qf__k">{label}</span>
      <div className="mll-qf__v">{children}</div>
      <div className="mll-qf__x">{clear}</div>
    </div>
  );
}

function FieldRow({
  field,
  query,
  disabled,
  setField,
  setInvalid,
}: {
  field: FormRowField;
  query: LibraryQuery;
  disabled: boolean;
  setField: (field: keyof LibraryQuery, value: unknown) => ApplyResult;
  setInvalid: (id: string, invalid: boolean) => void;
}) {
  const Content = QUERY_FORM_ROWS[field] as ComponentType<FormRowProps<FormRowField>>;
  const value = query[field];
  const onValidityChange = useCallback(
    (valid: boolean) => setInvalid(field, !valid),
    [field, setInvalid],
  );
  return (
    <Row
      label={FORM_ROW_LABELS[field]}
      clear={
        value !== null &&
        !disabled && (
          <button
            type="button"
            className="mll-qf__clear"
            aria-label={`${FORM_ROW_LABELS[field]}を外す`}
            onClick={() => setField(field, null)}
          >
            <I.x size={12} />
          </button>
        )
      }
    >
      <Content
        value={value as never}
        onChange={(next) => setField(field, next)}
        disabled={disabled}
        onValidityChange={onValidityChange}
      />
    </Row>
  );
}
