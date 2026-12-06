/* ==========================================================================
   富元旅行社 線上國外旅遊定型化契約確認與 HTML5 Canvas 手寫簽名板 (static/contract.js)
   路由：/contract/<高熵隨機通行碼>
   嚴格遵守：0 Emoji、0 全形驚嘆號、肖像權選填預設不勾選、零內部成本外洩
   ========================================================================== */

const CTR = {
  state: {
    token: "",
    contract: null,
    company: {},
    drawing: false,
    hasStroke: false,
    strokePoints: 0,
  },

  esc(s) {
    if (s === null || s === undefined) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },

  fmt(n) {
    return "NT$ " + Math.round(Number(n || 0)).toLocaleString("en-US");
  },

  toast(msg) {
    const el = document.getElementById("ctrToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 2800);
  },

  async init() {
    const parts = window.location.pathname.split("/").filter(Boolean);
    const token = parts.length >= 2 ? parts[1] : "";
    this.state.token = token;
    if (!token) {
      this.renderNotFound("契約連結無效或缺少安全通行碼。");
      return;
    }

    const res = await fetch(`/api/public/contract/${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!res.ok || !data.ok) {
      this.renderNotFound(data.error || "此份線上旅遊契約連結已失效或不存在，請洽富元旅行社門市專員。");
      return;
    }

    this.state.contract = data.contract;
    this.state.company = data.company || {};
    document.title = `${data.contract.contract_no} 國外旅遊定型化契約｜富元旅行社`;
    this.renderContract();
  },

  renderNotFound(msg) {
    document.getElementById("contractAppRoot").innerHTML = `
      <div style="max-width:560px; margin:5rem auto; background:#FFF; border:1px solid var(--ct-border); border-radius:8px; padding:2.2rem; text-align:center;">
        <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅行社" style="width:58px; height:58px; margin-bottom:0.8rem;" />
        <h2 style="font-family:var(--ct-serif); color:var(--ct-navy); margin:0 0 0.6rem;">無法開啟此份旅遊契約</h2>
        <p style="color:var(--ct-muted); margin:0 0 1.3rem;">${this.esc(msg)}</p>
        <a href="/" class="ctr-btn ctr-btn-primary">返回富元旅行社官方網站</a>
      </div>
    `;
  },

  copyLink() {
    const url = window.location.href;
    const fallback = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        this.toast(ok ? "已複製契約連結。" : "契約網址：" + url);
      } catch (_e) {
        this.toast("契約網址：" + url);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => this.toast("已複製契約連結。"))
        .catch(() => fallback());
    } else {
      fallback();
    }
  },

  renderContract() {
    const c = this.state.contract;
    const comp = this.state.company;
    const isSigned = c.status === "已簽署鎖定";

    const statusBadge = isSigned
      ? `<span class="ctr-badge signed">已完成電子簽署鎖定</span>`
      : `<span class="ctr-badge pending">待旅客審閱簽署</span>`;

    const signatureBlockHtml = isSigned
      ? `
        <div class="ctr-consent-box" style="background:#EAF6F0; border-color:#A4D4BE; border-left-color:var(--ct-green);">
          <div style="font-weight:700; color:var(--ct-green); margin-bottom:0.35rem;">本契約已完成線上確認簽署並鎖定留存</div>
          <div style="font-size:0.86rem; color:var(--ct-ink);">
            簽署時間：<strong>${this.esc(c.signed_at)}</strong> ｜ 簽署來源 IP：<strong>${this.esc(c.signer_ip || "已記錄")}</strong> ｜
            活動側拍分享授權：<strong>${c.photo_consent ? "同意授權風景側拍分享" : "不同意公開分享（僅作團務內部留存）"}</strong>
          </div>
          <div style="margin-top:0.85rem; background:#FFF; border:1px solid var(--ct-border); border-radius:6px; padding:0.75rem; display:inline-block;">
            <div style="font-size:0.78rem; color:var(--ct-muted); margin-bottom:0.3rem;">甲方（旅客代表人）手寫電子簽名影像：</div>
            <img src="${this.esc(c.signature_base64)}" alt="旅客電子簽名" style="max-width:320px; height:auto; display:block;" />
          </div>
        </div>
      `
      : `
        <form id="ctrSignForm" onsubmit="CTR.submitSignature(event)">
          <div class="ctr-consent-box">
            <label style="display:flex; align-items:flex-start; gap:0.6rem; cursor:pointer; font-size:0.92rem;">
              <input type="checkbox" id="ctrPhotoConsent" style="margin-top:0.28rem; width:18px; height:18px;" />
              <span>
                <strong>【選填・肖像與活動側拍授權】</strong>本人同意本次旅遊期間之自然風景活動側拍紀錄，得於遮蔽個人敏感資訊之前提下供富元旅行社官網或社群分享使用。
                <span style="display:block; font-size:0.82rem; color:var(--ct-muted); margin-top:0.2rem;">（本欄預設不勾選；若不勾選，隨團領隊將嚴格遵守不拍攝團員正面入鏡之規定，絕不影響任何參團權益。）</span>
              </span>
            </label>
          </div>

          <div style="margin-bottom:1rem;">
            <label style="display:flex; align-items:center; gap:0.55rem; cursor:pointer; font-weight:700; color:var(--ct-navy);">
              <input type="checkbox" id="ctrAgreeTerms" required style="width:18px; height:18px;" />
              <span>本人已詳閱並同意上述參團明細、退改規定與《國外旅遊定型化契約》條款內容 *</span>
            </label>
          </div>

          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
              <strong style="color:var(--ct-navy);">請於下方空白框內手寫簽名（支援手機手指觸控或滑鼠簽署） *</strong>
              <button type="button" class="ctr-btn no-print" onclick="CTR.clearCanvas()">清除重簽</button>
            </div>
            <div class="ctr-sig-wrap">
              <canvas id="ctrSigCanvas" class="ctr-sig-canvas" width="760" height="180"></canvas>
            </div>
          </div>

          <div style="margin-top:1.3rem; display:flex; justify-content:flex-end; gap:0.65rem;" class="no-print">
            <button type="submit" id="btnSubmitSig" class="ctr-btn ctr-btn-terra" style="padding:0.65rem 1.5rem; font-size:0.96rem;">
              確認無誤並送出電子簽署（送出後即鎖定存證）
            </button>
          </div>
        </form>
      `;

    document.getElementById("contractAppRoot").innerHTML = `
      <header class="ctr-topbar no-print">
        <div style="display:flex; align-items:center; gap:0.75rem;">
          <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅行社" style="width:36px; height:36px; background:#FFF; border-radius:6px; padding:2px;" />
          <div>
            <div style="font-weight:700;">富元旅行社有限公司 · 線上國外旅遊定型化契約確認系統</div>
            <div style="font-size:0.78rem; color:#CBD8E6;">契約編號：${this.esc(c.contract_no)} · 安全加密連線</div>
          </div>
        </div>
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
          <button type="button" class="ctr-btn" onclick="CTR.copyLink()">複製契約連結</button>
          <button type="button" class="ctr-btn ctr-btn-terra" onclick="window.print()">列印／另存契約 PDF</button>
        </div>
      </header>

      <main class="ctr-sheet">
        <div class="ctr-masthead">
          <div style="display:flex; align-items:center; gap:0.9rem;">
            <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅行社標誌" style="width:56px; height:56px;" />
            <div>
              <h1 style="font-family:var(--ct-serif); font-size:1.5rem; margin:0; color:var(--ct-navy);">國外旅遊定型化契約確認書</h1>
              <div style="font-size:0.82rem; color:var(--ct-muted); margin-top:0.2rem;">
                乙方：富元旅行社有限公司（代表人：${this.esc(comp.representative || "陳負責人")} · 交觀甲第 5968 號 · ${this.esc(comp.tqaa_member_no || "品保協會會員宜 0028 號")} · 統編 16409828）<br />
                門市地址：${this.esc(comp.address || "宜蘭縣羅東鎮公正路 353 號 1 樓")} ｜ 電話：${this.esc(comp.phone || "03-9616980")}
              </div>
            </div>
          </div>
          <div style="text-align:right;">
            ${statusBadge}
            <div style="font-size:0.8rem; color:var(--ct-muted); margin-top:0.35rem;">契約編號：${this.esc(c.contract_no)}</div>
          </div>
        </div>

        <h2 class="ctr-sec-title">一、參團旅遊明細與費用確認</h2>
        <div class="ctr-info-grid">
          <div><strong>甲方（旅客代表人）：</strong>${this.esc(c.customer_name)}</div>
          <div><strong>聯絡電話：</strong>${this.esc(c.customer_phone)}</div>
          <div style="grid-column:1/-1;"><strong>旅遊團體名稱：</strong>${this.esc(c.tour_name)}</div>
          <div><strong>出發與回程日期：</strong>${this.esc(c.departure_date)} 至 ${this.esc(c.return_date)}</div>
          <div><strong>報名總人數：</strong>共 ${Number(c.pax_count)} 位</div>
          <div><strong>每人團費單價：</strong>${this.fmt(c.unit_price)}</div>
          <div><strong>契約應付總金額：</strong><strong style="color:var(--ct-terra);">${this.fmt(c.total_amount)}</strong>（訂金／已收：${this.fmt(c.deposit_amount)}）</div>
        </div>

        <h2 class="ctr-sec-title">二、國外旅遊定型化契約核心條款與保險保障</h2>
        <div class="ctr-clause-box">${this.esc(c.contract_clauses)}</div>

        <h2 class="ctr-sec-title">三、出發前解除契約與退改賠償基準（觀光署法定標準）</h2>
        <div class="ctr-clause-box">${this.esc(c.cancellation_terms)}</div>

        <h2 class="ctr-sec-title">四、肖像權意願選填與甲方電子簽署存證</h2>
        ${signatureBlockHtml}
      </main>
    `;

    if (!isSigned) {
      this.bindSignatureCanvas();
    }
  },

  bindSignatureCanvas() {
    const canvas = document.getElementById("ctrSigCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#0F3554";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    this.state.drawing = false;
    this.state.hasStroke = false;
    this.state.strokePoints = 0;

    const getPos = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      return {
        x: (ev.clientX - rect.left) * scaleX,
        y: (ev.clientY - rect.top) * scaleY,
      };
    };

    canvas.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      canvas.setPointerCapture(ev.pointerId);
      const p = getPos(ev);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      this.state.drawing = true;
    });

    canvas.addEventListener("pointermove", (ev) => {
      if (!this.state.drawing) return;
      ev.preventDefault();
      const p = getPos(ev);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      this.state.hasStroke = true;
      this.state.strokePoints += 1;
    });

    const stopDraw = () => {
      this.state.drawing = false;
    };
    canvas.addEventListener("pointerup", stopDraw);
    canvas.addEventListener("pointercancel", stopDraw);
  },

  clearCanvas() {
    const canvas = document.getElementById("ctrSigCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    this.state.hasStroke = false;
    this.state.strokePoints = 0;
  },

  async submitSignature(e) {
    e.preventDefault();
    if (!this.state.hasStroke || this.state.strokePoints < 4) {
      this.toast("請先於簽名框內手寫簽名後再送出。");
      return;
    }
    const canvas = document.getElementById("ctrSigCanvas");
    const sigBase64 = canvas.toDataURL("image/png");
    const photoConsent = Boolean(document.getElementById("ctrPhotoConsent")?.checked);

    const btn = document.getElementById("btnSubmitSig");
    if (btn) btn.disabled = true;

    const res = await fetch(`/api/public/contract/${encodeURIComponent(this.state.token)}/sign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        signature_base64: sigBase64,
        photo_consent: photoConsent,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      if (btn) btn.disabled = false;
      this.toast(data.error || "簽署送出失敗，請稍後再試。");
      return;
    }

    this.state.contract = data.contract;
    this.toast("電子契約已完成簽署並加密鎖定存證。");
    this.renderContract();
  },
};

window.addEventListener("DOMContentLoaded", () => {
  CTR.init();
});
