// 実デバイスへの音声出力では再生クロックが数秒止まることがあり、再生位置を待つテストが揺れるため、偽の出力先にする。
export const SMOKE_BROWSER_ARGS = ["--disable-audio-output"];
