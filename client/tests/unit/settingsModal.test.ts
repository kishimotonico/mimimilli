// SettingsModal のEsc/backdrop挙動のコンポーネントテスト。
// TagPrefixSettings が react-query を使うため QueryClientProvider で包む。
import { createElement } from "react";
import { PresenceWrapper, pressBackdrop, pressEscape } from "./dialogTestUtils";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import SettingsModal from "../../src/features/settings/ui/SettingsModal";
import { SETTINGS_QUERY_KEYS } from "../../src/entities/settings/queryKeys";
import { ApiRequestError } from "../../src/shared/api/http";
import { mockApi } from "../helpers/api";
import { buildSettings } from "../helpers/builders";

beforeEach(() => {
  mockApi({
    "GET /api/settings": buildSettings({ rootFolder: "/audio" }),
    "GET /api/tag-prefixes": [],
    "GET /api/tag-prefixes/candidates": [],
    "GET /api/scan/candidates/exclusions": { exclusions: [] },
  });
});

interface RenderModalOptions {
  onClose?: Mock<() => void>;
  onChangeFolder?: Mock<(path: string) => Promise<unknown>>;
}

function renderModal(options: RenderModalOptions = {}) {
  const onClose = options.onClose ?? vi.fn<() => void>();
  const onChangeFolder = options.onChangeFolder ?? vi.fn<(path: string) => Promise<unknown>>();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), buildSettings({ rootFolder: "/audio" }));
  const store = createStore();
  render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        JotaiProvider,
        { store },
        createElement(SettingsModal, {
          onClose,
          onChangeFolder,
          onExport: vi.fn(),
        }),
      ),
    ),
    { wrapper: PresenceWrapper },
  );
  return { onClose, onChangeFolder };
}

describe("SettingsModal", () => {
  it("DLsite連携の節を出さない", () => {
    renderModal();

    expect(screen.queryByText("DLSITE連携")).toBeNull();
    expect(screen.queryByRole("button", { name: /未設定項目/ })).toBeNull();
  });

  it("ルートフォルダー編集中のEscapeは編集フォームだけを閉じ、モーダルは閉じない", async () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole("button", { name: "変更" }));
    expect(screen.getByLabelText("ルートフォルダーのパス")).toBeInTheDocument();

    await pressEscape();

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("ルートフォルダーのパス")).toBeNull();
  });

  it("編集中でないときのEscapeは設定モーダルを閉じる", async () => {
    const { onClose } = renderModal();
    await pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("backdropクリックは編集中は編集フォームだけを閉じ、モーダルは閉じない", async () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole("button", { name: "変更" }));
    expect(screen.getByLabelText("ルートフォルダーのパス")).toBeInTheDocument();

    await pressBackdrop();

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("ルートフォルダーのパス")).toBeNull();
  });

  it("ルートフォルダー編集中の×ボタンは編集フォームだけを閉じ、モーダルは閉じない", () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole("button", { name: "変更" }));
    expect(screen.getByLabelText("ルートフォルダーのパス")).toBeInTheDocument();

    const closeButtons = screen.getAllByRole("button", { name: "閉じる" });
    fireEvent.click(closeButtons[0]!);

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("ルートフォルダーのパス")).toBeNull();
  });

  it("パネル内側のクリックでは閉じない", () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByText("ルートフォルダー"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("閲覧モードのルートフォルダーパスは選択可能クラスを持つ", () => {
    renderModal();
    expect(screen.getByText("/audio")).toHaveClass("mll-selectable");
  });

  it("ヘッダーの閉じるボタンに accessible name がある", () => {
    renderModal();
    expect(screen.getAllByRole("button", { name: "閉じる" }).length).toBeGreaterThanOrEqual(1);
  });

  it("保存中はボタンに保存中と表示し、二重送信できない", async () => {
    let resolveChange!: () => void;
    const onChangeFolder = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveChange = resolve;
        }),
    );
    renderModal({ onChangeFolder });
    fireEvent.click(screen.getByRole("button", { name: "変更" }));
    fireEvent.change(screen.getByLabelText("ルートフォルダーのパス"), {
      target: { value: "/new/root" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    const savingButton = await screen.findByRole("button", { name: "保存中..." });
    expect(savingButton).toBeDisabled();
    fireEvent.click(savingButton);
    expect(onChangeFolder).toHaveBeenCalledTimes(1);

    resolveChange();
    await waitFor(() => {
      expect(screen.queryByLabelText("ルートフォルダーのパス")).toBeNull();
    });
  });

  it("保存中はフッターの閉じるボタンもモーダルを閉じない（アンマウント後のstate更新を防ぐ）", async () => {
    let resolveChange!: () => void;
    const onChangeFolder = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveChange = resolve;
        }),
    );
    const { onClose } = renderModal({ onChangeFolder });
    fireEvent.click(screen.getByRole("button", { name: "変更" }));
    fireEvent.change(screen.getByLabelText("ルートフォルダーのパス"), {
      target: { value: "/new/root" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await screen.findByRole("button", { name: "保存中..." });

    const footerCloseButton = screen
      .getAllByRole("button", { name: "閉じる" })
      .find((button) => button.tagName === "BUTTON" && button.textContent === "閉じる")!;
    fireEvent.click(footerCloseButton);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("ルートフォルダーのパス")).toBeInTheDocument();

    resolveChange();
    await waitFor(() => {
      expect(screen.queryByLabelText("ルートフォルダーのパス")).toBeNull();
    });
  });

  it("保存失敗時はエラーメッセージを表示し、編集フォームを開いたままにする", async () => {
    const onChangeFolder = vi.fn(() =>
      Promise.reject(
        new ApiRequestError(400, "invalid_request", "指定したフォルダーが見つかりません"),
      ),
    );
    renderModal({ onChangeFolder });
    fireEvent.click(screen.getByRole("button", { name: "変更" }));
    fireEvent.change(screen.getByLabelText("ルートフォルダーのパス"), {
      target: { value: "/no/such/folder" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "指定したフォルダーが見つかりません",
    );
    expect(screen.getByLabelText("ルートフォルダーのパス")).toBeInTheDocument();
  });
});
