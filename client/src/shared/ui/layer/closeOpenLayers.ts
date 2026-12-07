import { openLayers } from "./layerDom";

/** 開いている層の数が減らないまま Esc を送り直す回数の上限（Esc を受けても閉じない層で止めるための安全弁） */
const MAX_STALLED = 3;
const MAX_ATTEMPTS = 12;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * 開いている層（メニュー・ポップオーバー・コンボボックス・セレクト・日付のカレンダー）を、一番手前から Esc で全部閉じる。
 * Esc を押したときと同じ経路なので、各層が自分の閉じ方（フォーカスを引き金へ戻す）で閉じる。Esc で手前の1つだけが閉じるので、
 * 1つ送るごとに1フレーム待って（zag が層の積みから外す遅れを吸収する）、開いている層の数が減ったかを見てから次へ進む。
 * 開いている層かどうかは `openLayers()`（content の data-state）で決める。閉じる途中の要素へは Esc を送らない
 */
export async function closeOpenLayers(): Promise<void> {
  let stalled = 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const open = openLayers();
    const top = open[open.length - 1];
    if (!top) return;
    top.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await nextFrame();
    if (openLayers().length < open.length) stalled = 0;
    else if (++stalled >= MAX_STALLED) return;
  }
}
