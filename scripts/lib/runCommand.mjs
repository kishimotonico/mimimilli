import crossSpawn from "cross-spawn";

/** コマンドを標準入出力そのままで流し、終了コードを返す。起動に失敗したら例外。 */
export function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = crossSpawn(command, args, { stdio: "inherit", ...options });
    child.on("error", reject);
    child.on("exit", (code, signal) => resolve(signal ? 1 : (code ?? 1)));
  });
}
