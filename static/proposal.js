/* ==========================================================================
   富元旅行社標準六段式行程建議書渲染腳本 (static/proposal.js — fuyuan-itinerary-pdf)
   ========================================================================== */

const PROP = {
  data: null,

  esc(s) {
    if (s === null || s === undefined) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },

  toast(msg) {
    const el = document.getElementById("propToast");
    if (!el) return;
    el.textContent = msg;
    el.style.display = "block";
    clearTimeout(this._t);
    this._t = setTimeout(() => {
      el.style.display = "none";
    }, 3000);
  },

  async init() {
    const segs = window.location.pathname.split("/").filter(Boolean);
    const ref = decodeURIComponent(segs[segs.length - 1] || "");
    if (!ref || ref === "proposal") {
      document.getElementById("proposalRoot").innerHTML =
        `<div class="loading-box">未指定行程編號，請由富元管理後台點選「產出富元標準行程表 PDF」開啟。</div>`;
      return;
    }
    const res = await fetch(`/api/public/proposal/${encodeURIComponent(ref)}`);
    const json = await res.json();
    if (!res.ok || !json.ok || !json.proposal) {
      document.getElementById("proposalRoot").innerHTML =
        `<div class="loading-box">${this.esc(json.error || "查無此份行程建議書資料。")}</div>`;
      return;
    }
    this.data = json.proposal;
    this.render();
  },

  render() {
    const p = this.data;
    const b = p.brand;
    const hb = p.header_banner;

    const cleanTitle = p.pdf_filename.replace(/\.pdf$/i, "");
    document.title = cleanTitle;

    const badge = document.getElementById("propStatusBadge");
    if (badge) {
      badge.textContent = p.status_badge;
      badge.className = p.is_confirmed ? "prop-badge" : "prop-badge draft";
    }
    const fnEl = document.getElementById("propFilenameHint");
    if (fnEl) fnEl.textContent = `標準輸出檔名：${p.pdf_filename}`;
    const lineBtn = document.getElementById("propLineBtn");
    if (lineBtn && b.line_url) lineBtn.href = b.line_url;

    const hlHtml = (p.highlights || [])
      .map(
        (h, i) => `
        <div class="hl-card">
          <div class="hl-idx">HIGHLIGHT 0${i + 1}</div>
          <div class="hl-text">${this.esc(h)}</div>
        </div>`
      )
      .join("");

    const flRows = (p.flights || [])
      .map(
        (f) => `
        <tr>
          <td style="font-weight:700; width:88px;">${this.esc(f.segment)}</td>
          <td>${this.esc(f.airline_flight)}</td>
          <td>${this.esc(f.schedule)}</td>
          <td>${this.esc(f.baggage)}</td>
        </tr>`
      )
      .join("");

    const daysHtml = (p.daily_schedule || [])
      .map(
        (d) => `
        <article class="day-block">
          <div class="day-head">
            <span class="day-pill">DAY ${String(d.day).padStart(2, "0")}</span>
            <div class="day-title">${this.esc(d.theme_title)}</div>
          </div>
          <div class="day-periods">
            <div class="period-item"><span class="period-lbl">上午行程</span>${this.esc(d.morning)}</div>
            <div class="period-item"><span class="period-lbl">下午行程</span>${this.esc(d.afternoon)}</div>
            <div class="period-item"><span class="period-lbl">晚間安排</span>${this.esc(d.evening)}</div>
          </div>
          <div class="day-meals-hotel">
            <span>餐食｜早餐：${this.esc(d.breakfast)} ・ 午餐：${this.esc(d.lunch)} ・ 晚餐：${this.esc(d.dinner)}</span>
            <span>住宿｜${this.esc(d.hotel)}</span>
          </div>
        </article>`
      )
      .join("");

    const incItems = (p.cost_and_notes?.inclusions || []).map((x) => `<li>${this.esc(x)}</li>`).join("");
    const excItems = (p.cost_and_notes?.exclusions || []).map((x) => `<li>${this.esc(x)}</li>`).join("");
    const remItems = (p.cost_and_notes?.booking_reminders || []).map((x) => `<li>${this.esc(x)}</li>`).join("");

    document.getElementById("proposalRoot").innerHTML = `
      <!-- 1. Header & Cover Banner -->
      <header class="sec-brand-header">
        <div class="brand-id-left">
          <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅行社標誌" class="brand-id-logo" />
          <div>
            <div class="brand-id-zh">${this.esc(b.company_name)}</div>
            <div class="brand-id-en">${this.esc(b.english_name)} · 甲種旅行社（${this.esc(b.license)}・註冊編號 ${this.esc(b.registration_no)}）</div>
          </div>
        </div>
        <div class="brand-id-right">
          <div class="brand-tagline">${this.esc(b.tagline)}</div>
          <div>電話：${this.esc(b.phone)} ｜ 傳真：${this.esc(b.fax)}</div>
          <div>官方 LINE：${this.esc(b.line_id)}</div>
        </div>
      </header>

      <section class="cover-banner-box">
        <div class="cover-eyebrow">行程編號：${this.esc(p.doc_code)} ｜ ${this.esc(hb.region)} ｜ ${this.esc(p.status_badge)}${hb.luodong_transfer ? " ｜ 含宜蘭羅東專車接機規劃" : ""}</div>
        <h1 class="cover-title">${this.esc(hb.title)}</h1>
        <div class="cover-meta-grid">
          <div>
            <div class="cover-meta-label">預計出發日期／檔期</div>
            <div class="cover-meta-val">${this.esc(hb.travel_dates)}</div>
          </div>
          <div>
            <div class="cover-meta-label">旅遊天數</div>
            <div class="cover-meta-val">${this.esc(hb.duration_label)}</div>
          </div>
          <div>
            <div class="cover-meta-label">每人參考團費（新台幣）</div>
            <div class="cover-meta-val price">${this.esc(hb.reference_price_label)}</div>
          </div>
        </div>
      </section>

      <!-- 2. 行程三大亮點 -->
      <section class="proposal-sec">
        <h2 class="sec-heading"><span class="sec-num">1</span>行程三大亮點</h2>
        <div class="highlights-grid">${hlHtml}</div>
      </section>

      <!-- 3. 參考航班資訊 -->
      <section class="proposal-sec">
        <h2 class="sec-heading"><span class="sec-num">2</span>參考航班資訊表</h2>
        <table class="flight-table">
          <thead>
            <tr>
              <th>航段</th>
              <th>航空公司與班號</th>
              <th>起飛／抵達時間與航點</th>
              <th>託運行李額度</th>
            </tr>
          </thead>
          <tbody>${flRows}</tbody>
        </table>
      </section>

      <!-- 4. 每日詳細行程 -->
      <section class="proposal-sec">
        <h2 class="sec-heading"><span class="sec-num">3</span>每日詳細行程（Day 1 ～ Day ${hb.days}）</h2>
        ${daysHtml}
      </section>

      <!-- 5. 費用說明與報名須知 -->
      <section class="proposal-sec">
        <h2 class="sec-heading"><span class="sec-num">4</span>費用說明與報名須知</h2>
        <div class="cost-two-col">
          <div class="cost-box">
            <h4>團費包含項目</h4>
            <ul>${incItems}</ul>
          </div>
          <div class="cost-box">
            <h4>團費不包含項目</h4>
            <ul>${excItems}</ul>
          </div>
        </div>
        <div class="reminder-box">
          <h4>報名提醒與證件效期須知</h4>
          <ul>${remItems}</ul>
        </div>
      </section>

      <!-- 6. 固定頁尾聯絡欄 -->
      <footer class="proposal-footer">
        <div>
          <strong style="color:var(--pr-navy); font-size:0.95rem;">${this.esc(b.company_name)}（${this.esc(b.english_name)}）</strong><br />
          <span>服務地址：${this.esc(b.address)}（國立羅東高級中學正對面）</span><br />
          <span>聯絡電話：${this.esc(b.phone)} ｜ 傳真：${this.esc(b.fax)} ｜ 官方 LINE：${this.esc(b.line_id)}（${this.esc(b.line_url)}）</span>
        </div>
        <div style="text-align:right; color:var(--pr-muted); font-size:0.8rem;">
          <div style="font-weight:700; color:var(--pr-terra);">${this.esc(b.tagline)}</div>
          <div>甲種旅行社・${this.esc(b.license)}・註冊編號 ${this.esc(b.registration_no)}・統一編號 ${this.esc(b.tax_id)}</div>
        </div>
      </footer>
    `;
  },

  triggerPrintPdf() {
    if (this.data?.pdf_filename) {
      document.title = this.data.pdf_filename.replace(/\.pdf$/i, "");
    }
    window.print();
  },

  copyShareUrl() {
    const url = window.location.href;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => this.toast("已複製行程建議書網址，可直接貼至官方 LINE 傳給貴賓。"))
        .catch(() => this._fallbackCopy(url));
    } else {
      this._fallbackCopy(url);
    }
  },

  _fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch (_) {}
    ta.remove();
    this.toast("已複製行程建議書網址，可直接貼至官方 LINE 傳給貴賓。");
  },
};

window.addEventListener("DOMContentLoaded", () => {
  PROP.init();
});
