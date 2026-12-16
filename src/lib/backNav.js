// Androidの「戻るボタン」(ブラウザの「戻る」・iPhoneの左スワイプも同じ)で、アプリの画面を戻せるようにする仕組み。
//
// このアプリは、画面を切り替えても、ブラウザの履歴(history)に何も残らない作りだった。
// そのため、Androidの戻るボタンを押すと、前の画面ではなく、アプリごと閉じてしまっていた。
// ここで、画面を移動するたびに履歴を1つ積み、戻るボタンで1つ前の画面に戻れるようにする。
//
// ・履歴の一番下には「番人(guard)」を1つ置く。いちばん最初の画面で戻るボタンを押したときに、
//   開いているモーダルを閉じられるようにするため。番人に着いたら「もう一度押すと閉じる」と出す
// ・モーダルは、履歴を積まない。戻るボタンが押されたら、開いているモーダルを閉じて、
//   外れた履歴を積みなおす(画面は動かさない)。モーダルを×で閉じても、履歴は汚れない
// ・各履歴には、画面の名前(page)と、ひとつ前の画面の名前(prev)を持たせる。
//   ページの「← ホーム」などで、ひとつ前の画面に戻るときは、履歴を増やさずに、1つ戻る

let cur = null; // いま表示している履歴の中身
let onPageFn = null;
const closers = []; // 開いているモーダルなどの、「戻るで閉じる」関数(あとから開いたものが後ろ)
let hintTimer = null;

const mk = (kind, page, prev) => ({ igumi: 1, kind, page, prev: prev ?? null });

function showExitHint() {
  if (typeof document === "undefined") return;
  let el = document.getElementById("igumi-exit-hint");
  if (!el) {
    el = document.createElement("div");
    el.id = "igumi-exit-hint";
    el.textContent = "もう一度「戻る」を押すと、アプリを閉じるよ";
    Object.assign(el.style, {
      position: "fixed", left: "50%", bottom: "90px", transform: "translateX(-50%)", maxWidth: "88vw",
      background: "rgba(31,41,55,0.92)", color: "#fff", padding: "10px 16px", borderRadius: "999px",
      fontSize: "13px", fontWeight: "700", zIndex: "9999", pointerEvents: "none", textAlign: "center",
      fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif",
    });
    document.body.appendChild(el);
  }
  el.style.display = "block";
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { el.style.display = "none"; }, 2500);
}

function handlePop(e) {
  const st = e.state;
  if (!st || !st.igumi) return; // このアプリが積んだ履歴ではない。何もしない
  if (closers.length) {
    // モーダルが開いている。閉じるだけにして、画面は動かさない(外れた履歴を積みなおす)
    const close = closers[closers.length - 1];
    history.pushState(cur, "");
    close();
    return;
  }
  cur = st;
  if (st.kind === "guard") showExitHint();
  if (onPageFn) onPageFn(st.page);
}

/** アプリが開いたときに1回呼ぶ。initialPage は最初に表示する画面、onPage は「戻る」で画面を切り替える関数 */
export function installBackNav({ initialPage, onPage }) {
  onPageFn = onPage;
  const st = history.state;
  if (st && st.igumi) {
    // 再読み込み・復帰のあと。履歴はそのまま使って、いま表示する画面の名前だけ合わせる
    cur = { ...st, page: initialPage };
    history.replaceState(cur, "");
  } else {
    history.replaceState(mk("guard", initialPage), "");
    cur = mk("page", initialPage, null);
    history.pushState(cur, "");
  }
  window.addEventListener("popstate", handlePop);
  return () => {
    window.removeEventListener("popstate", handlePop);
    onPageFn = null;
  };
}

/** 画面を移動するときに呼ぶ(App の nav から)。履歴を積む。ひとつ前の画面に戻るときは、1つ戻る */
export function goPage(p) {
  if (!cur || cur.page === p) return;
  closers.length = 0; // 画面を移るので、開いているモーダルは、画面ごと消える
  if (cur.kind === "page" && cur.prev === p) {
    history.back();
    return;
  }
  const next = mk("page", p, cur.page);
  history.pushState(next, "");
  cur = next;
}

/** 「戻るボタンで閉じたいもの」(モーダルなど)を登録する。外すための関数が返る */
export function registerBackClose(fn) {
  closers.push(fn);
  return () => {
    const i = closers.lastIndexOf(fn);
    if (i >= 0) closers.splice(i, 1);
  };
}
