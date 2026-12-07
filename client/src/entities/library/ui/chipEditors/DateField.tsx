import { DatePicker, useDatePicker } from "@ark-ui/react/date-picker";
import { Portal } from "@ark-ui/react/portal";
import { parseDate, type DateValue } from "@internationalized/date";
import { useMemo, useState, type KeyboardEvent } from "react";
import { layerContainer } from "../../../../shared/ui/layer/layerDom";
import { layerPositioning } from "../../../../shared/ui/layer/layerPositioning";
import { I } from "../../../../shared/ui/Icon";
import { parseDateInput } from "../../dateInput";

interface DateFieldProps {
  text: string;
  onTextChange: (text: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  /** 空の入力・読めない入力・始めが終わりより後のとき true（枠を --danger にする） */
  invalid: boolean;
  label: string;
  /** カレンダーで日付を選んだ（YYYY-MM-DD） */
  onPick: (iso: string) => void;
}

const WEEK_STARTS_ON_SUNDAY = 0;

const NEXT = { day: "次の月", month: "次の年", year: "次の10年" } as const;
const PREV = { day: "前の月", month: "前の年", year: "前の10年" } as const;

/** カレンダーの読み上げ・ラベルを日本語にする */
const CALENDAR_TRANSLATIONS = {
  dayCell: (state: { valueText: string }) => `${state.valueText}を選ぶ`,
  nextTrigger: (view: keyof typeof NEXT) => NEXT[view],
  prevTrigger: (view: keyof typeof PREV) => PREV[view],
  viewTrigger: (view: string) =>
    view === "day" ? "月を選ぶ" : view === "month" ? "年を選ぶ" : "日付に戻る",
  monthSelect: "月",
  yearSelect: "年",
  clearTrigger: "日付を消す",
  trigger: () => "カレンダー",
  content: "カレンダー",
};

/** 日付の入力（2026/12/01・2026-12-01・20261201 を読む）と、右のカレンダーのボタン。カレンダーは Ark UI の DatePicker */
export default function DateField({
  text,
  onTextChange,
  onKeyDown,
  onBlur,
  invalid,
  label,
  onPick,
}: DateFieldProps) {
  const parsed = parseDateInput(text);
  // 所属するポップオーバーの内側へポータルする（外側の層が「外のクリック」で閉じないように、重なりも同じ層に入れる）
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const container = useMemo(() => ({ current: layerContainer(anchor) }), [anchor]);
  const picker = useDatePicker({
    locale: "ja-JP",
    startOfWeek: WEEK_STARTS_ON_SUNDAY,
    selectionMode: "single",
    closeOnSelect: true,
    value: parsed === null ? [] : [parseDate(parsed)],
    translations: CALENDAR_TRANSLATIONS,
    positioning: layerPositioning({ placement: "bottom-start" }),
    onValueChange: ({ value }: { value: DateValue[] }) => {
      const picked = value[0];
      if (picked) onPick(picked.toString());
    },
  });
  return (
    <DatePicker.RootProvider value={picker} lazyMount unmountOnExit>
      <DatePicker.Control
        ref={setAnchor}
        className="mll-datefield"
        data-invalid={invalid || undefined}
      >
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          data-choice-input
          placeholder="日付"
          aria-label={label}
          aria-invalid={invalid || undefined}
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
        />
        <DatePicker.Trigger className="mll-datefield__cal" aria-label={`${label}のカレンダー`}>
          <I.calendar size={14} />
        </DatePicker.Trigger>
      </DatePicker.Control>
      <Portal container={container}>
        <DatePicker.Positioner>
          <DatePicker.Content className="mll-cal z-50 rounded-2 border border-line-soft bg-paper-1 shadow-pop">
            <CalendarViews />
          </DatePicker.Content>
        </DatePicker.Positioner>
      </Portal>
    </DatePicker.RootProvider>
  );
}

function CalendarViews() {
  return (
    <>
      <DatePicker.View view="day">
        <DatePicker.Context>
          {(api) => (
            <>
              <DatePicker.ViewControl className="mll-cal__head">
                <DatePicker.PrevTrigger className="mll-cal__nav" aria-label="前の月">
                  <I.chev size={12} style={{ transform: "rotate(180deg)" }} />
                </DatePicker.PrevTrigger>
                <DatePicker.ViewTrigger className="mll-cal__title">
                  <DatePicker.RangeText />
                </DatePicker.ViewTrigger>
                <DatePicker.NextTrigger className="mll-cal__nav" aria-label="次の月">
                  <I.chev size={12} />
                </DatePicker.NextTrigger>
              </DatePicker.ViewControl>
              <DatePicker.Table>
                <DatePicker.TableHead>
                  <DatePicker.TableRow>
                    {api.weekDays.map((weekDay, index) => (
                      <DatePicker.TableHeader key={index}>{weekDay.narrow}</DatePicker.TableHeader>
                    ))}
                  </DatePicker.TableRow>
                </DatePicker.TableHead>
                <DatePicker.TableBody>
                  {api.weeks.map((week, weekIndex) => (
                    <DatePicker.TableRow key={weekIndex}>
                      {week.map((day, dayIndex) => (
                        <DatePicker.TableCell key={dayIndex} value={day}>
                          <DatePicker.TableCellTrigger className="mll-cal__cell">
                            {day.day}
                          </DatePicker.TableCellTrigger>
                        </DatePicker.TableCell>
                      ))}
                    </DatePicker.TableRow>
                  ))}
                </DatePicker.TableBody>
              </DatePicker.Table>
            </>
          )}
        </DatePicker.Context>
      </DatePicker.View>
      <DatePicker.View view="month">
        <DatePicker.Context>
          {(api) => (
            <>
              <DatePicker.ViewControl className="mll-cal__head">
                <DatePicker.PrevTrigger className="mll-cal__nav" aria-label="前の年">
                  <I.chev size={12} style={{ transform: "rotate(180deg)" }} />
                </DatePicker.PrevTrigger>
                <DatePicker.ViewTrigger className="mll-cal__title">
                  <DatePicker.RangeText />
                </DatePicker.ViewTrigger>
                <DatePicker.NextTrigger className="mll-cal__nav" aria-label="次の年">
                  <I.chev size={12} />
                </DatePicker.NextTrigger>
              </DatePicker.ViewControl>
              <DatePicker.Table>
                <DatePicker.TableBody>
                  {api.getMonthsGrid({ columns: 4, format: "short" }).map((months, rowIndex) => (
                    <DatePicker.TableRow key={rowIndex}>
                      {months.map((month, index) => (
                        <DatePicker.TableCell key={index} value={month.value}>
                          <DatePicker.TableCellTrigger className="mll-cal__cell">
                            {month.label}
                          </DatePicker.TableCellTrigger>
                        </DatePicker.TableCell>
                      ))}
                    </DatePicker.TableRow>
                  ))}
                </DatePicker.TableBody>
              </DatePicker.Table>
            </>
          )}
        </DatePicker.Context>
      </DatePicker.View>
      <DatePicker.View view="year">
        <DatePicker.Context>
          {(api) => (
            <>
              <DatePicker.ViewControl className="mll-cal__head">
                <DatePicker.PrevTrigger className="mll-cal__nav" aria-label="前の10年">
                  <I.chev size={12} style={{ transform: "rotate(180deg)" }} />
                </DatePicker.PrevTrigger>
                <DatePicker.ViewTrigger className="mll-cal__title">
                  <DatePicker.RangeText />
                </DatePicker.ViewTrigger>
                <DatePicker.NextTrigger className="mll-cal__nav" aria-label="次の10年">
                  <I.chev size={12} />
                </DatePicker.NextTrigger>
              </DatePicker.ViewControl>
              <DatePicker.Table>
                <DatePicker.TableBody>
                  {api.getYearsGrid({ columns: 4 }).map((years, rowIndex) => (
                    <DatePicker.TableRow key={rowIndex}>
                      {years.map((year, index) => (
                        <DatePicker.TableCell key={index} value={year.value}>
                          <DatePicker.TableCellTrigger className="mll-cal__cell">
                            {year.label}
                          </DatePicker.TableCellTrigger>
                        </DatePicker.TableCell>
                      ))}
                    </DatePicker.TableRow>
                  ))}
                </DatePicker.TableBody>
              </DatePicker.Table>
            </>
          )}
        </DatePicker.Context>
      </DatePicker.View>
    </>
  );
}
