// モーダルや、画面の中の「詳細」などを、Androidの戻るボタンで閉じられるようにするフック。
// 使い方: useBackClose(() => setSel(null), !!sel)  ← 第2引数が true の間だけ、戻るボタンで handler が呼ばれる
import { useEffect, useRef } from "react";
import { registerBackClose } from "./backNav";

export function useBackClose(handler, active = true) {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });
  useEffect(() => {
    if (!active) return undefined;
    return registerBackClose(() => { if (ref.current) ref.current(); });
  }, [active]);
}
