import crossSpawn from "cross-spawn";

/**
 * コマンドを標準入出力そのままで流し、終了コードを返す。起動に失敗したら例外。
 * SIGINT・SIGTERM は子に転送し、子が終わってから返す。
 */
export function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = crossSpawn(command, args, { stdio: "inherit", ...options });
    const handlers = ["SIGINT", "SIGTERM"].map((signal) => {
      const handler = () => child.kill(signal);
      process.on(signal, handler);
      return [signal, handler];
    });
    const detach = () => handlers.forEach(([signal, handler]) => process.off(signal, handler));
    child.on("error", (error) => {
      detach();
      reject(error);
    });
    child.on("exit", (code, signal) => {
      detach();
      resolve(signal ? 1 : (code ?? 1));
    });
  });
}
