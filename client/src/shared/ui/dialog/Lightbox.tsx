import DialogLayer from "./DialogLayer";

interface LightboxProps {
  src: string;
  alt: string;
  onClose: () => void;
}

/** 画像を画面全体にオーバーレイ拡大表示する。ライブラリ詳細パネルの
 *  カバーサムネイル・ファイルモードの画像プレビューで共通に使う。 */
export default function Lightbox({ src, alt, onClose }: LightboxProps) {
  return (
    <DialogLayer onClose={onClose} label={alt} motionKind="lightbox">
      <img src={src} alt={alt} className="max-h-[92vh] max-w-[92vw] object-contain" />
    </DialogLayer>
  );
}
