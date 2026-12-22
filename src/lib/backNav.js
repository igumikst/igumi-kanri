// Androidの「戻るボタン」(ブラウザの「戻る」・iPhoneの左スワイプも同じ)で、アプリの画面を戻せるようにする仕組み。
//
// このアプリは、画面を切り替えても、ブラウザの履歴(history)に何も残らない作りだった。
// そのため、Androidの戻るボタンを押すと、前の画面ではなく、アプリごと閉じてしまっていた。
// ここで、画面を移動するたびに履歴を1つ積み、戻るボタンで1つ前の画面に戻れるようにする。
//
// 決まり
// ・履歴の1つ1つが、「いまの画面」と「そこまでの画面の並び(path)」を自分で持っている。
//   アプリが開き直されても(裏から戻ってきて自動で再読み込みされたときなど)、
//   いまの履歴の中身から、画面と並びをそのまま復元できる。
//   (以前は、開き直すと画面だけホームに戻って、履歴は前の画面の分が残っていたため、
//    戻るボタンを押すと、前に見ていた画面に急に飛んでいた)
// ・履歴の一番下には「番人(guard)」を1つ置く。いちばん最初の画面で戻るボタンを押したときに、
//   開いているモーダルを閉じられるようにするため。番人に着いたら「もう一度押すと閉じる」と出す
// ・モーダルは、履歴を積まない。戻るボタンが押されたら、開いているモーダルを閉じて、
//   外れた履歴を積みなおす(画面は動かさない)。モーダルを×で閉じても、履歴は汚れない
// ・「← ホーム」のように、いちばん最初の画面、または1つ前の画面へ移るときは、履歴を増やさず、
//   その画面まで戻る(そうしないと、戻るボタンを押すたびに、さっきまでいた画面が次々に出てしまう)
// ・戻る操作の途中で、次の画面移動が来たときは、戻り終わるまで待ってから行う(続けて押しても順番が崩れない)

const MARK = 2; // この仕組みの履歴の印(形を変えたら上げる)。前の形(1)の履歴は、見つけたら飛ばす

let cur = null; // いま表示している履歴の中身 { igumi, depth, kind, page, path }
let onPageFn = null;
const closers = []; // 開いているモーダルなどの、「戻るで閉じる」関数(あとから開いたものが後ろ)
let hintTimer = null;
let busy = false; // history.go のあと、戻り終わる(popstateが来る)のを待っている間は true
let busyTimer = null;
let queued; // 戻っている間に押された、次の画面移動(画面の名前)

const isMine = (st) => !!st && st.igumi === MARK && Array.isArray(st.path) && typeof st.page === "string";
const entry = (kind, page, path) => ({ igumi: MARK, depth: path.length - 1, kind, page, path });

function showExitHint() {
  if (typeof document === "undefined" || !document.body) return;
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

// 履歴を n 個戻る(戻り終わるまで busy)
function travel(n) {
  busy = true;
  clearTimeout(busyTimer);
  // 万一、戻る操作が実行されなかったときに、ずっと止まらないための保険
  busyTimer = setTimeout(() => { busy = false; runQueued(); }, 1000);
  history.go(-n);
}

function runQueued() {
  if (queued === undefined) return;
  const q = queued;
  queued = undefined;
  goPage(q);
}

function handlePop(e) {
  const st = e.state;
  busy = false;
  clearTimeout(busyTimer);
  if (st && st.igumi === 1) {
    // 前の形で積まれた古い履歴(この仕組みに切り替わる前に開いていたタブの分)。画面は動かさず、飛ばす
    history.back();
    return;
  }
  if (!isMine(st)) return; // このアプリが積んだ履歴ではない。何もしない
  if (closers.length) {
    // モーダルが開いている。閉じるだけにして、画面は動かさない(外れた履歴を積みなおす)
    const close = closers[closers.length - 1];
    history.pushState(cur, "");
    close();
    return;
  }
  cur = st;
  if (st.kind === "guard") showExitHint();
  if (queued !== undefined) { runQueued(); return; }
  if (onPageFn) onPageFn(st.page);
}

/** 開き直したあとの最初の画面。履歴に残っていれば、それを使う(なければ null) */
export function savedBackPage() {
  return isMine(history.state) ? history.state.page : null;
}

/**
 * アプリが開いたときに1回呼ぶ。
 * initialPage: 最初に表示している画面 / rootPage: アプリのいちばん最初の画面(ホームなど) / onPage: 「戻る」で画面を切り替える関数
 */
export function installBackNav({ initialPage, rootPage, onPage }) {
  onPageFn = onPage;
  if (!cur) {
    const st = history.state;
    if (isMine(st)) {
      // 開き直された(再読み込み・古い履歴に戻った)。いまの履歴の中身から、そのまま続ける
      cur = st;
      if (initialPage !== st.page) {
        // 履歴とは別の画面で開かれた(電話からの復帰など)。その画面を、上に積む
        cur = entry("page", initialPage, [...st.path, initialPage]);
        history.pushState(cur, "");
      } else if (st.kind === "guard") {
        showExitHint();
      }
    } else {
      // 開いた直後。いまの履歴を番人に変えて、その上に最初の画面を積む
      const guard = entry("guard", rootPage, [rootPage]);
      history.replaceState(guard, "");
      cur = entry("page", initialPage, [rootPage, initialPage]);
      history.pushState(cur, "");
    }
  }
  window.addEventListener("popstate", handlePop);
  return () => {
    window.removeEventListener("popstate", handlePop);
    onPageFn = null;
  };
}

/**
 * 画面を移動するときに呼ぶ(App の nav から)。履歴を積む。
 * 1つ前の画面、またはいちばん最初の画面へ移るときは、積まずに、そこまで戻る
 */
export function goPage(p) {
  if (!cur) return;
  if (busy) { queued = p; return; } // 戻っている途中。戻り終わってから行う
  if (cur.page === p) return;
  closers.length = 0; // 画面を移るので、開いているモーダルは、画面ごと消える
  const d = cur.depth;
  if (d >= 2 && cur.path[d - 1] === p) { travel(1); return; }
  if (d >= 2 && cur.path[1] === p) { travel(d - 1); return; }
  const next = entry("page", p, [...cur.path, p]);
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

/**
 * 「戻っていいですか?」の確認でOKされたあとに、本当に1つ前の画面へ戻る。
 * 開いている「戻るで閉じる」ものを全部外してから、履歴を1つ戻す
 */
export function goBackForReal() {
  closers.length = 0;
  history.back();
}
