// 音声出力デバイスの立ち上がりで再生クロックが数秒止まり、再生位置を待つテストが揺れるため無効にする。
export const SMOKE_BROWSER_ARGS = ["--disable-audio-output"];
