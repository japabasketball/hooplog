// =====================================================================
// HoopLog コーチモード — 選手側 同期モジュール（ドロップイン / 本体React非改変）
//
// 使い方（index.html の </body> の直前に1行）:
//   <script type="module" src="hooplog-firebase.js"></script>
//
// 設定画面の中に「👥 チーム」カードが出て、チーム参加＆自動同期ができる。
// 本体(React)には一切触らない（ノードを足すだけ／localStorage監視で自動同期）。
// =====================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCssCi0XQT9r9YtMjWAk7cLqAhkOLuioag",
  authDomain: "hooplog-e36e0.firebaseapp.com",
  projectId: "hooplog-e36e0",
  storageBucket: "hooplog-e36e0.firebasestorage.app",
  messagingSenderId: "866637533360",
  appId: "1:866637533360:web:483eca428325f28bd3ab75"
};

// ---- 本体アプリのlocalStorageキー ----
const K = {
  cal:   "hooplog-cal",
  zones: "hooplog-custom-zones",
  goals: "hooplog-goals",
  overall: "hooplog-overall-goal",
  team:  "hooplog-team"             // このモジュール用: {code, nickname, name}
};

let app, auth, db, uid = null, syncing = false, lastHash = "";

function getLS(k, fallback) {
  try { return JSON.parse(localStorage.getItem(k) || fallback); }
  catch { return JSON.parse(fallback); }
}
function teamInfo() { return getLS(K.team, "null"); }

function collectPlayerData() {
  const t = teamInfo();
  return {
    nickname: (t && t.nickname) ? String(t.nickname).slice(0, 20) : "選手",
    cal:      getLS(K.cal, "{}"),
    zones:    getLS(K.zones, "[]"),
    goals:    getLS(K.goals, "{}"),
    overallGoal: getLS(K.overall, "null"),
    updatedAt: serverTimestamp()
  };
}
function dataHash() {
  return [K.cal, K.zones, K.goals, K.overall].map(k => localStorage.getItem(k) || "").join("|");
}

async function ensureAuth() {
  if (uid) return uid;
  await signInAnonymously(auth);
  return new Promise(res => { onAuthStateChanged(auth, u => { if (u) { uid = u.uid; res(uid); } }); });
}

async function push() {
  const t = teamInfo();
  if (!t || !t.code) return { ok: false, reason: "no-team" };
  if (syncing) return { ok: false, reason: "busy" };
  if (!navigator.onLine) { setStatus("オフライン：つながったら自動で同期します"); return { ok: false, reason: "offline" }; }
  syncing = true;
  try {
    await ensureAuth();
    await setDoc(doc(db, "teams", t.code, "players", uid), collectPlayerData(), { merge: true });
    lastHash = dataHash();
    setStatus("同期済み ✓");
    return { ok: true };
  } catch (e) {
    setStatus("同期エラー（電波を確認してください）");
    console.warn("[HoopLog sync] push failed:", e && e.message);
    return { ok: false, reason: "error", error: e };
  } finally { syncing = false; }
}

async function joinTeam(code, nickname) {
  code = (code || "").trim().toUpperCase();
  nickname = (nickname || "").trim().slice(0, 20);
  if (code.length < 6) return { ok: false, reason: "コードが短すぎます" };
  if (!nickname)       return { ok: false, reason: "ニックネームを入れてください" };
  await ensureAuth();
  const snap = await getDoc(doc(db, "teams", code));
  if (!snap.exists()) return { ok: false, reason: "そのチームコードは見つかりません" };
  localStorage.setItem(K.team, JSON.stringify({ code, nickname, name: snap.data().name || "" }));
  const r = await push();
  if (!r.ok) return { ok: false, reason: "参加はできましたが同期に失敗。電波を確認してもう一度。" };
  return { ok: true, teamName: snap.data().name || "" };
}

async function leaveTeam() {
  const t = teamInfo();
  if (t && t.code && uid) { try { await deleteDoc(doc(db, "teams", t.code, "players", uid)); } catch (e) {} }
  localStorage.removeItem(K.team);
}

function startAutoSync() {
  setInterval(() => {
    const t = teamInfo();
    if (t && t.code && dataHash() !== lastHash) push();
  }, 5000);
  window.addEventListener("online", () => { if (teamInfo()) push(); });
}

// ---------------- モーダル UI（自己完結） ----------------
let statusEl = null;
function setStatus(txt) { if (statusEl) statusEl.textContent = txt; }

function buildModal() {
  if (document.getElementById("hlteam-ov")) return;
  const css = document.createElement("style");
  css.textContent = `
  #hlteam-ov{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.65);display:none;align-items:center;justify-content:center;padding:18px;}
  #hlteam-ov.on{display:flex;}
  #hlteam-card{width:100%;max-width:400px;max-height:88vh;overflow:auto;background:#20203a;border:1px solid #3a3a55;border-radius:18px;
    padding:22px 20px;color:#E8E8E8;font-family:-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;box-sizing:border-box;}
  #hlteam-card h2{margin:0 0 6px;font-size:20px;}
  #hlteam-card .sub{color:#9a9ab5;font-size:12.5px;margin:0 0 14px;line-height:1.7;}
  #hlteam-card label{display:block;font-size:12px;color:#9a9ab5;margin:12px 0 5px;}
  #hlteam-card input{width:100%;padding:13px;border-radius:10px;border:1px solid #3a3a55;background:#15152a;color:#fff;font-size:16px;box-sizing:border-box;}
  .hlteam-b{width:100%;margin-top:18px;padding:14px;border-radius:12px;border:none;background:#F4A200;color:#15152a;font-size:16px;font-weight:800;cursor:pointer;}
  .hlteam-b.ghost{background:#2a2a44;border:1px solid #3a3a55;color:#E8E8E8;font-weight:700;margin-top:10px;}
  #hlteam-card .close{margin-top:14px;width:100%;padding:12px;background:none;border:none;color:#9a9ab5;font-size:14px;cursor:pointer;}
  #hlteam-card .st{font-size:12.5px;color:#4CAF50;margin-top:12px;text-align:center;min-height:16px;}
  #hlteam-card .joined{background:#15152a;border:1px solid #2a2a44;border-radius:10px;padding:12px;font-size:14px;}
  #hlteam-card .joined b{color:#F4A200;}
  #hlteam-entry .eb{width:100%;padding:13px;border-radius:11px;border:none;background:#F4A200;color:#15152a;font-size:15px;font-weight:800;cursor:pointer;}
  `;
  document.head.appendChild(css);
  const ov = document.createElement("div");
  ov.id = "hlteam-ov";
  ov.innerHTML = `<div id="hlteam-card"></div>`;
  document.body.appendChild(ov);
  ov.addEventListener("click", e => { if (e.target === ov) ov.classList.remove("on"); });
}

function renderModal() {
  const card = document.getElementById("hlteam-card");
  const t = teamInfo();
  if (t && t.code) {
    card.innerHTML = `
      <h2>👥 チーム</h2>
      <p class="sub">記録は自動でコーチに共有されます（ニックネームと数字だけ。本名・学校名は送られません）。</p>
      <div class="joined">参加中：<b>${esc(t.name || t.code)}</b><br>
        <span style="color:#9a9ab5">あなた：${esc(t.nickname)}</span></div>
      <div class="st" id="hlteam-st"></div>
      <button class="hlteam-b" id="hlteam-sync">今すぐ同期</button>
      <button class="hlteam-b ghost" id="hlteam-leave">チームを抜ける</button>
      <button class="close" id="hlteam-close">閉じる</button>`;
    statusEl = card.querySelector("#hlteam-st");
    card.querySelector("#hlteam-sync").onclick = async () => { setStatus("同期中…"); await push(); };
    card.querySelector("#hlteam-leave").onclick = async () => {
      if (confirm("チームを抜けると、コーチからあなたの記録が見えなくなります。よろしいですか？")) { await leaveTeam(); renderModal(); }
    };
  } else {
    card.innerHTML = `
      <h2>👥 チームに参加</h2>
      <p class="sub">コーチからもらったチームコードを入れると、記録がコーチに共有されます。本名・学校名は送られません。</p>
      <label>チームコード</label>
      <input id="hlteam-code" placeholder="例: YACHIYO-7X2K" autocapitalize="characters">
      <label>ニックネーム</label>
      <input id="hlteam-nick" placeholder="例: しゅんや" maxlength="20">
      <div class="st" id="hlteam-st" style="color:#e57373"></div>
      <button class="hlteam-b" id="hlteam-join">参加する</button>
      <button class="close" id="hlteam-close">閉じる</button>`;
    statusEl = card.querySelector("#hlteam-st");
    card.querySelector("#hlteam-join").onclick = async () => {
      const code = card.querySelector("#hlteam-code").value;
      const nick = card.querySelector("#hlteam-nick").value;
      setStatus("参加中…");
      const r = await joinTeam(code, nick);
      if (r.ok) {
        // 設定カードを「参加中」表示に更新（Observerが入れ直す）
        const ec = document.getElementById("hlteam-entry"); if (ec) ec.remove();
        setStatus("参加しました ✓ 自動で同期します");
        setTimeout(() => { const ov = document.getElementById("hlteam-ov"); if (ov) ov.classList.remove("on"); }, 900);
      } else setStatus(r.reason);
    };
  }
  card.querySelector("#hlteam-close").onclick = () => document.getElementById("hlteam-ov").classList.remove("on");
}
function openModal() { buildModal(); renderModal(); document.getElementById("hlteam-ov").classList.add("on"); }

// ---------------- 設定画面に「チーム」カードを差し込む ----------------
function injectEntry() {
  if (document.getElementById("hlteam-entry")) return;
  let anchorCard = null, divs = document.getElementsByTagName("div");
  for (let i = 0; i < divs.length; i++) {
    let d = divs[i], direct = "";
    for (let j = 0; j < d.childNodes.length; j++) if (d.childNodes[j].nodeType === 3) direct += d.childNodes[j].textContent;
    if (direct.indexOf("スポット管理") >= 0) {
      let el = d;
      for (let k = 0; k < 6; k++) { const st = (el.getAttribute && el.getAttribute("style")) || ""; if (st.indexOf("border-radius") >= 0) { anchorCard = el; break; } el = el.parentElement; if (!el) break; }
      if (anchorCard) break;
    }
  }
  if (!anchorCard) return;
  const cont = anchorCard.parentNode; if (!cont) return;
  let faq = null, ch = cont.children;
  for (let n = 0; n < ch.length; n++) if ((ch[n].innerText || "").indexOf("よくある質問") >= 0) { faq = ch[n]; break; }
  const t = teamInfo();
  const card = document.createElement("div");
  card.id = "hlteam-entry";
  card.setAttribute("style", "background:rgb(45,45,68);border-radius:12px;padding:16px;margin-bottom:16px;");
  card.innerHTML = '<div style="font-size:16px;font-weight:800;margin-bottom:8px;">👥 チーム</div>'
    + '<p style="color:#9a9ab5;font-size:12.5px;line-height:1.6;margin:0 0 12px;">' +
      (t && t.code
        ? '参加中：<b style="color:#F4A200">' + esc(t.name || t.code) + '</b>。記録は自動でコーチに共有されます。'
        : 'コーチからもらったコードで参加すると、記録がコーチに共有されます（数字とニックネームだけ）。')
    + '</p>'
    + '<button class="eb" id="hlteam-open">' + (t && t.code ? 'チーム設定を開く' : 'チームに参加する') + '</button>';
  if (faq) cont.insertBefore(card, faq); else cont.appendChild(card);
  const ob = card.querySelector("#hlteam-open");
  if (ob) ob.addEventListener("click", openModal);
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

// ---------------- 起動 ----------------
function boot() {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (e) { console.warn("[HoopLog] Firebase init failed:", e && e.message); }
  buildModal();
  lastHash = dataHash();
  if (teamInfo()) { ensureAuth().then(push).catch(() => {}); }
  startAutoSync();
  let pending = false;
  const schedule = () => { if (pending) return; pending = true; setTimeout(() => { pending = false; injectEntry(); }, 400); };
  try { new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  injectEntry();
  window.HoopLogSync = { push, joinTeam, leaveTeam, teamInfo };
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
