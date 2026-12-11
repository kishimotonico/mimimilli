import { useState } from "react";
import type { Cover } from "@mimimilli/shared";
import CoverPlaceholder from "./CoverPlaceholder";
import { getCoverImageUrl } from "../api";

interface CoverImgProps {
  id: string;
  title: string;
  /** 表示可能なカバー。null は正方形プレースホルダで表す。image が無ければ版だけで読み分ける */
  cover: (Pick<NonNullable<Cover>, "version"> & { image?: string }) | null;
  size?: number;
  radius?: number;
  fit?: "fixed" | "fill";
  /** img の object-fit。既定 cover（クロップして敷き詰め）。contain は縦横比を保って
   * 余白ありで収める（集中モードの全面カバー表示等、縦横比を可変にしたい場合に使う）。 */
  objectFit?: "cover" | "contain";
  requestWidth?: number;
  loading?: "eager" | "lazy";
}

export default function CoverImg({
  id,
  title,
  cover,
  size = 32,
  radius = 4,
  fit = "fixed",
  objectFit = "cover",
  requestWidth,
  loading = "eager",
}: CoverImgProps) {
  // 読めなかった URL と画像ファイルを覚え、今と同じときだけプレースホルダーにする。
  // 作品・カバーの世代・幅が変わると URL が変わり、最初の描画から画像に戻る。
  // 世代は大きさと更新時刻から決まるので、同じ世代の別ファイルに替わっても画像ファイルで見分ける
  const [failed, setFailed] = useState<string | null>(null);
  const src = cover ? getCoverImageUrl(id, cover.version, requestWidth) : null;
  const sourceKey = src === null ? null : `${src}\n${cover?.image ?? ""}`;
  // 別の URL・ファイルになったら失敗を忘れる。A 失敗→B→A では A を読み直す
  if (failed !== null && failed !== sourceKey) setFailed(null);

  const fixedSize = fit === "fixed" ? size : undefined;

  if (src !== null && failed !== sourceKey) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        loading={loading}
        width={fixedSize}
        height={fixedSize}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          objectFit,
          borderRadius: radius,
        }}
        onError={() => setFailed(sourceKey)}
      />
    );
  }
  return <CoverPlaceholder id={id} title={title} size={fixedSize} borderRadius={radius} />;
}
