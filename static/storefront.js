/* ==========================================================================
   富元旅行社官方網站前端互動邏輯 (static/storefront.js v3.0)
   1. 動態載入後台設定之品牌標誌、FB/IG/LINE 官方連結與常設收費表
   2. 清楚區分「近期確定開團」與「精選團體與歷年路線參考」兩大專區
   3. 全面採「免預付・線上預約卡位 ＋ 一鍵導流官方 LINE 對接專人」
   ========================================================================== */

const SF = {
  state: {
    largeFont: false,
    region: "ALL",
    month: "ALL",
    theme: "ALL",
    company: {},
    itineraries: [],
    departures: [],
    services: [],
    activeItinerary: null,
    refPostId: null,
  },

  async init() {
    this.captureRefPost();
    await this.loadCatalog();
  },

  captureRefPost() {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = (params.get("ref_post") || "").trim();
      if (/^\d+$/.test(raw) && Number(raw) > 0) {
        this.state.refPostId = Number(raw);
        sessionStorage.setItem("fuyuan_ref_post_id", String(this.state.refPostId));
        return;
      }
      const saved = (sessionStorage.getItem("fuyuan_ref_post_id") || "").trim();
      if (/^\d+$/.test(saved) && Number(saved) > 0) {
        this.state.refPostId = Number(saved);
      }
    } catch (_) {
      // sessionStorage 若受瀏覽器隱私模式限制則僅使用當頁記憶體狀態
    }
  },

  esc(s) {
    if (s === null || s === undefined) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },

  fmtMoney(n) {
    return "NT$ " + Math.round(Number(n || 0)).toLocaleString("en-US");
  },

  toggleFont() {
    this.state.largeFont = !this.state.largeFont;
    document.documentElement.classList.toggle("large-font", this.state.largeFont);
    const btn = document.getElementById("btnSfFont");
    btn.classList.toggle("active", this.state.largeFont);
    btn.textContent = this.state.largeFont ? "標準字級" : "字級放大";
  },

  renderThemeBanner(theme) {
    const palettes = {
      "ocean-kyushu": ["#0F3554", "#245A85", "#C88A36"],
      "autumn-tohoku": ["#3B231A", "#7C3E26", "#D4944A"],
      "alpine-hokuriku": ["#1B3B4B", "#3A6B7E", "#DCE6EC"],
      "coastal-danang": ["#164E46", "#2B7A6E", "#E0A952"],
      "heritage-shikoku": ["#25364A", "#4A627A", "#C88A36"],
    };
    const [c1, c2, acc] = palettes[theme] || palettes["ocean-kyushu"];
    return `
      <svg class="card-art-banner" viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
        <rect width="600" height="160" fill="${c1}" />
        <circle cx="485" cy="48" r="22" fill="${acc}" opacity="0.82" />
        <path d="M0 122 L110 122 C160 122 205 74 275 72 C335 70 385 102 440 112 L600 122 L600 160 L0 160 Z" fill="${c2}" />
        <path d="M0 138 C140 124 280 128 420 142 C490 148 550 144 600 134 L600 160 L0 160 Z" fill="#FAF7F2" opacity="0.16" />
      </svg>`;
  },

  async loadCatalog() {
    const res = await fetch("/api/public/catalog");
    const data = await res.json();
    if (!data.ok) return;

    this.state.company = data.company || {};
    this.state.departures = data.departures || [];
    this.state.itineraries = data.itineraries || [];
    this.state.services = data.services || [];

    this.applyCompanySettings();
    this.renderDepartures();
    this.renderItineraries();
    this.renderServices();
  },

  applyCompanySettings() {
    const c = this.state.company;
    if (c.active_logo) {
      const logoImg = document.getElementById("sfBrandLogo");
      if (logoImg) logoImg.src = `/brand-logo.svg?v=${encodeURIComponent(c.active_logo)}`;
    }
    const lineUrl = c.line_official_url || "https://page.line.me/rcl4844i";
    const fbUrl = c.fb_page_url || "https://www.facebook.com/fuyuantravel1998";
    const igUrl = c.ig_profile_url || "https://www.instagram.com/fuyuantravel_luodong";

    ["hdrLineLink", "dockLineLink", "ftrLineLink"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.href = lineUrl;
    });
    ["hdrFbLink", "dockFbLink", "ftrFbLink"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.href = fbUrl;
    });
    ["hdrIgLink", "ftrIgLink"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.href = igUrl;
    });

    const footerMeta = document.getElementById("sfFooterMeta");
    if (footerMeta && c.address) {
      footerMeta.innerHTML = `
        服務理念：${this.esc(c.tagline || "誠信第一・服務第一・品質第一")} ｜ 門市地址：${this.esc(c.address)}<br />
        服務電話：${this.esc(c.phone || "03-961-6980")} ｜ 傳真：${this.esc(c.fax || "03-9610583")} ｜ 營業時間：${this.esc(c.hours || "")} ｜ 官方 LINE：${this.esc(c.line_official_id || "@rcl4844i")}<br />
        代表人：${this.esc(c.representative || "陳負責人")} ｜ 交通部觀光署甲種旅行業執照：${this.esc(c.license || "交觀甲第 5968 號")}（註冊編號 ${this.esc(c.registration_no || "596800")}） ｜ ${this.esc(c.tqaa_member_no || "品保協會會員編號：宜 0028 號")} ｜ 統一編號：${this.esc(c.tax_id || "16409828")}<br />
        法定保險揭露：${this.esc(c.insurance_disclosure || "旅行業責任保險（500萬意外險＋20萬意外醫療）與履約保證保險齊備")}
      `;
    }
  },

  filterRegion(region) {
    this.state.region = region;
    document.querySelectorAll("#sfRegionFilter .filter-link").forEach((b) => {
      b.classList.toggle("active", b.dataset.region === region);
    });
    this.renderItineraries();
  },

  applyComboFilter() {
    this.state.month = document.getElementById("sfMonthFilter")?.value || "ALL";
    this.state.theme = document.getElementById("sfThemeFilter")?.value || "ALL";
    this.renderItineraries();
  },

  renderCardVisual(it) {
    const themeBadge = `<span class="card-theme-badge">${this.esc(it.theme_tag || "溫泉慢旅")} · ${
      (it.operation_mode || "").includes("併團") ? "同業聯營代售" : "富元自組企劃"
    }</span>`;
    if (it.cover_image_url) {
      return `
        <div class="card-photo-wrap">
          <img src="${this.esc(it.cover_image_url)}" alt="${this.esc(it.title)}" class="card-photo-img" loading="lazy" />
          ${themeBadge}
        </div>`;
    }
    return `<div style="position:relative;">${this.renderThemeBanner(it.cover_theme)}${themeBadge}</div>`;
  },

  renderDepartures() {
    const tbody = document.getElementById("sfDeparturesBody");
    if (!this.state.departures.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--sf-muted);">近期確定出發梯次整理中，歡迎點擊上方官方 LINE 洽詢。</td></tr>`;
      return;
    }

    tbody.innerHTML = this.state.departures
      .map((t) => {
        const confirmed = t.remaining_to_min === 0;
        const statusHtml = confirmed
          ? `<span class="status-indicator"><span class="dot dot-green"></span>已達門檻確定出發（差 ${t.seats_left} 人滿團）</span>`
          : `<span class="status-indicator"><span class="dot dot-terra"></span>目前已報名 ${t.current_pax} 人（還差 ${t.remaining_to_min} 人成團／上限 ${t.max_pax} 人）</span>`;
        return `
          <tr>
            <td style="white-space:nowrap;">
              <div style="font-weight:700; color:var(--sf-navy-deep);">${this.esc(t.departure_date)} 出發</div>
              <div style="font-size:0.8rem; color:var(--sf-muted);">回程：${this.esc(t.return_date)}</div>
            </td>
            <td>
              <div style="font-weight:700; color:var(--sf-navy-deep);">${this.esc(t.tour_name)}</div>
              <div style="font-size:0.8rem; color:var(--sf-muted);">團號：${this.esc(t.tour_code)} · ${this.esc(t.region)} · ${
          (t.operation_mode || "").includes("併團") ? "同業聯營／代售" : "富元自組出團"
        }</div>
            </td>
            <td>${this.esc(t.guide_name)}</td>
            <td>${t.luodong_pickup ? "羅東高中對面富元門市專車接送" : "桃園機場集合（可加購羅東接機）"}</td>
            <td>${statusHtml}</td>
            <td style="white-space:nowrap;">
              ${
                t.original_price && t.original_price > t.unit_price
                  ? `<div class="price-orig">原價 ${this.fmtMoney(t.original_price)}</div>`
                  : ""
              }
              <div style="font-weight:800; color:var(--sf-terracotta);">早鳥成團 ${this.fmtMoney(t.early_bird_price || t.unit_price)}</div>
            </td>
            <td>
              <button type="button" class="btn-solid" style="padding:0.4rem 0.9rem; font-size:0.84rem;" onclick="SF.openTourModalByDeparture(${t.id})">
                免預付卡位
              </button>
            </td>
          </tr>`;
      })
      .join("");
  },

  renderItineraries() {
    const grid = document.getElementById("sfItinerariesGrid");
    let items = this.state.itineraries.slice();
    if (this.state.region !== "ALL") {
      items = items.filter((x) => x.region === this.state.region || (this.state.region === "日本北海道" && x.region.includes("北海道")));
    }
    if (this.state.month !== "ALL") {
      items = items.filter(
        (x) =>
          (x.departure_months || "").includes("全年") ||
          (x.departure_months || "")
            .split(",")
            .map((m) => m.trim())
            .includes(this.state.month)
      );
    }
    if (this.state.theme !== "ALL") {
      items = items.filter((x) => (x.theme_tag || "") === this.state.theme);
    }

    if (!items.length) {
      grid.innerHTML = `<div style="grid-column:1/-1; padding:2rem; background:#FFF; border:1px solid var(--sf-line); text-align:center; color:var(--sf-muted);">目前無符合此篩選組合之公開參考路線，歡迎填寫下方「獨立包團專屬詢價單」或透過官方 LINE 由專人規劃。</div>`;
      return;
    }

    grid.innerHTML = items
      .map((it) => {
        const origP = Number(it.original_price || it.price_plan_a || 0);
        const ebP = Number(it.early_bird_price || it.price_plan_b || it.price_plan_a || 0);
        return `
        <article class="tour-editorial-card">
          ${this.renderCardVisual(it)}
          <div class="card-content">
            <div class="card-meta-line">
              ${this.esc(it.region)} · ${it.days}日${Math.max(1, it.days - 1)}夜 · 適遊：${this.esc(it.departure_months || "全年")} · 滿 ${it.min_pax} 人可包團
            </div>
            <h3 class="card-title">${this.esc(it.title)}</h3>
            <p class="card-summary">${this.esc(it.selling_points || it.plan_a_highlights)}</p>
            <div class="card-footer-row">
              <div class="price-display">
                ${origP > ebP ? `<span class="price-orig">原價 ${this.fmtMoney(origP)}</span>` : ""}
                <span>早鳥成團價 <strong class="price-early">${this.fmtMoney(ebP)}</strong> 起</span>
              </div>
              <button type="button" class="btn-secondary" style="padding:0.48rem 1rem; font-size:0.86rem;" onclick="SF.openTourModal(${it.id})">
                查看行程與費用明細
              </button>
            </div>
          </div>
        </article>`;
      })
      .join("");
  },

  renderServices() {
    const tbody = document.getElementById("sfServicesBody");
    tbody.innerHTML = this.state.services
      .map((s) => {
        const isCustom = Number(s.total_price || 0) === 0;
        return `
          <tr>
            <td style="font-weight:700; color:var(--sf-navy-deep);">${this.esc(s.name)}</td>
            <td>${isCustom ? "—" : this.fmtMoney(s.gov_fee)}</td>
            <td>${isCustom ? "免詢價費" : this.fmtMoney(s.service_fee)}</td>
            <td style="font-weight:700; color:var(--sf-terracotta);">${isCustom ? this.esc(s.price_label) : this.fmtMoney(s.total_price)}</td>
            <td style="font-size:0.84rem; color:var(--sf-muted);">
              <div>${this.esc(s.work_days)}</div>
              <div>應備：${this.esc(s.docs)}</div>
            </td>
          </tr>`;
      })
      .join("");

    const sel = document.getElementById("svcSelect");
    sel.innerHTML = this.state.services
      .map(
        (s) =>
          `<option value="${this.esc(s.code)}">${this.esc(s.name)}${s.total_price > 0 ? `（${this.fmtMoney(s.total_price)}）` : ""}</option>`
      )
      .join("");
    this.updateServiceEstimate();
  },

  updateServiceEstimate() {
    const code = document.getElementById("svcSelect").value;
    const qty = Math.max(1, Number(document.getElementById("svcQty").value || 1));
    const svc = this.state.services.find((s) => s.code === code);
    const estBox = document.getElementById("svcEstTotal");
    if (!svc || Number(svc.total_price || 0) === 0) {
      estBox.value = "專人查價回覆（免預付）";
    } else {
      estBox.value = `${this.fmtMoney(svc.total_price * qty)}（到店交件或確認後收款）`;
    }
  },

  renderBookingSuccessHtml(data) {
    const lineUrl = data.line_official_url || this.state.company.line_official_url || "https://page.line.me/rcl4844i";
    const lineId = data.line_official_id || this.state.company.line_official_id || "@rcl4844i";
    return `
      <div>
        <div style="font-weight:700; color:#0F3554; margin-bottom:0.25rem;">預約單號：${this.esc(data.order_no)}（免預付卡位成功）</div>
        <div style="font-weight:500;">${this.esc(data.message)}</div>
        <a href="${this.esc(lineUrl)}" target="_blank" rel="noopener noreferrer" class="line-handoff-cta">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5c0 4.4-4 8-9 8-1.3 0-2.6-.2-3.7-.7L3 20.5l1.4-3.8C3.5 15.3 3 13.5 3 11.5c0-4.4 4-8 9-8s9 3.6 9 8z"/></svg>
          <span>加入富元官方 LINE（${this.esc(lineId)}）對接專人</span>
        </a>
      </div>
    `;
  },

  async submitServiceBooking(e) {
    e.preventDefault();
    const payload = {
      booking_type: "passport_visa",
      service_code: document.getElementById("svcSelect").value,
      customer_name: document.getElementById("svcName").value.trim(),
      phone: document.getElementById("svcPhone").value.trim(),
      quantity: Number(document.getElementById("svcQty").value || 1),
      notes: document.getElementById("svcNotes").value.trim(),
      ref_post_id: this.state.refPostId || null,
    };

    const res = await fetch("/api/public/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    const box = document.getElementById("svcResultBox");
    if (data.ok) {
      box.innerHTML = this.renderBookingSuccessHtml(data);
      box.classList.add("show");
      document.getElementById("sfServiceForm").reset();
      this.updateServiceEstimate();
    } else {
      box.textContent = data.error || "送出失敗，請稍後再試";
      box.classList.add("show");
    }
  },

  openTourModalByDeparture(tourId) {
    const dep = this.state.departures.find((d) => d.id === tourId);
    if (!dep) return;
    const itn = this.state.itineraries.find((i) => i.id === dep.itinerary_id);
    if (itn) {
      this.openTourModal(itn.id, dep.id);
      return;
    }
    // 若該出發梯次對應之行程未重複列於精選庫，直接以梯次內容開啟預約視窗
    const syntheticItn = {
      id: 0,
      code: dep.tour_code,
      title: dep.tour_name,
      region: dep.region,
      days: 5,
      min_pax: dep.min_pax,
      original_price: dep.original_price || dep.unit_price + 3000,
      early_bird_price: dep.early_bird_price || dep.unit_price,
      cover_image_url: dep.cover_image_url || "",
      inclusions: dep.inclusions || "",
      exclusions: dep.exclusions || "",
      co_op_disclosure: dep.co_op_disclosure || "",
      price_plan_a: dep.original_price || dep.unit_price,
      price_plan_b: dep.early_bird_price || dep.unit_price,
      plan_a_highlights: dep.highlights || dep.pickup_note,
      plan_b_highlights: "確定開團招募梯次，免預付線上卡位保留名額",
      daily_plan: dep.daily_plan || [],
    };
    this.openTourModalObject(syntheticItn, dep.id);
  },

  openTourModal(itineraryId, preselectedTourId = null) {
    const it = this.state.itineraries.find((x) => x.id === itineraryId);
    if (!it) return;
    this.openTourModalObject(it, preselectedTourId);
  },

  openTourModalObject(it, preselectedTourId = null) {
    this.state.activeItinerary = it;
    const matchingDeps = this.state.departures.filter(
      (d) => (it.id && d.itinerary_id === it.id) || d.id === preselectedTourId
    );
    const depOptions = matchingDeps.length
      ? matchingDeps
          .map(
            (d) =>
              `<option value="${d.id}" ${d.id === preselectedTourId ? "selected" : ""}>【確定開團梯次】${this.esc(d.departure_date)} 出發｜${this.esc(d.tour_code)}（目前 ${d.current_pax}/${d.max_pax} 人）</option>`
          )
          .join("") + `<option value="">協助代訂其他日期同業團／滿額獨立包團</option>`
      : `<option value="">非現成梯次：請專人協助代訂同業團或滿 ${it.min_pax} 人獨立包團</option>`;

    const daysHtml = (it.daily_plan || []).length
      ? it.daily_plan
          .map(
            (d) => `
            <div class="day-item">
              <div style="font-weight:700; color:var(--sf-navy-deep); margin-bottom:0.25rem;">第 ${d.day} 天｜${this.esc(d.title)}</div>
              ${d.desc ? `<div style="font-size:0.9rem; color:var(--sf-muted); margin-bottom:0.4rem;">${this.esc(d.desc)}</div>` : ""}
              <div style="font-size:0.85rem; color:var(--sf-cypress); font-weight:600;">
                早餐：${this.esc(d.breakfast)} ｜ 午餐：${this.esc(d.lunch)} ｜ 晚餐：${this.esc(d.dinner)} ｜ 住宿：${this.esc(d.hotel)}
              </div>
            </div>`
          )
          .join("")
      : `<div class="day-item" style="color:var(--sf-muted);">詳細每日航班與住宿動線將由門市專員透過官方 LINE 提供完整說明書。</div>`;

    document.getElementById("sfModalHeaderTitle").textContent = it.title;
    document.getElementById("sfModalContent").innerHTML = `
      <div style="margin-bottom:1.25rem;">
        <div style="font-size:0.85rem; color:var(--sf-ochre); font-weight:700;">
          代碼：${this.esc(it.code)} · ${this.esc(it.region)} · 全程 ${it.days} 天 · 主題：${this.esc(it.theme_tag || "溫泉慢旅")}
        </div>
        <h2 style="font-family:var(--sf-serif); margin:0.3rem 0 0.65rem; color:var(--sf-navy-deep);">${this.esc(it.title)}</h2>
        ${
          it.co_op_disclosure
            ? `<div style="background:#F7F4EE; border:1px solid var(--sf-line); border-left:4px solid var(--sf-navy); padding:0.6rem 0.9rem; font-size:0.84rem; margin-bottom:0.85rem;">${this.esc(it.co_op_disclosure)}</div>`
            : ""
        }
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem;">
          <div style="background:#FFF; border:1px solid var(--sf-line); padding:1rem; border-radius:4px;">
            <div style="font-size:0.84rem; font-weight:700; color:var(--sf-terracotta);">早鳥成團優惠價 ／ 精選方案</div>
            <div style="margin:0.2rem 0;">
              ${
                (it.original_price || it.price_plan_a) > (it.early_bird_price || it.price_plan_b)
                  ? `<span class="price-orig">原價 ${this.fmtMoney(it.original_price || it.price_plan_a)}</span>`
                  : ""
              }
              <span style="font-size:1.45rem; font-weight:800; color:var(--sf-terracotta);">${this.fmtMoney(it.early_bird_price || it.price_plan_b)}</span>
              <small style="font-size:0.82rem; color:var(--sf-muted);">/ 人含稅起</small>
            </div>
            <div style="font-size:0.88rem; color:var(--sf-muted);">${this.esc(it.plan_b_highlights || it.plan_a_highlights)}</div>
          </div>
          <div style="background:#FFF; border:1px solid var(--sf-line); padding:1rem; border-radius:4px;">
            <div style="font-size:0.84rem; font-weight:700; color:var(--sf-navy);">尊榮百選住宿餐標升等案</div>
            <div style="font-size:1.45rem; font-weight:700; color:var(--sf-navy); margin:0.2rem 0;">${this.fmtMoney(it.price_plan_a)} <small style="font-size:0.82rem; font-weight:400;">/ 人參考價</small></div>
            <div style="font-size:0.88rem; color:var(--sf-muted);">${this.esc(it.plan_a_highlights)}</div>
          </div>
        </div>

        <div class="inc-exc-grid">
          <div class="inc-box">
            <strong style="display:block; color:#1B5E44; margin-bottom:0.25rem;">團費包含項目（透明揭露）</strong>
            <div>${this.esc(it.inclusions || "往返經濟艙團體機票含稅、表列溫泉與市區住宿、每日表列餐食、日本綠牌合法巴士、表列門票與責任履約保險。")}</div>
          </div>
          <div class="exc-box">
            <strong style="display:block; color:var(--sf-terracotta); margin-bottom:0.25rem;">團費不包含項目</strong>
            <div>${this.esc(it.exclusions || "隨團導遊領隊服務費（建議每人每日 NT$ 300）、個人新辦護照規費、單人房差額及私人消費。")}</div>
          </div>
        </div>
      </div>

      <h3 style="font-family:var(--sf-serif); color:var(--sf-navy-deep); margin:1rem 0 0.6rem;">每日行程與餐宿安排</h3>
      ${daysHtml}

      <div class="booking-form-card" style="margin-top:1.4rem;">
        <h3>免預付・線上預約卡位／詢問包團與同業團代訂</h3>
        <p style="margin:0 0 0.9rem; font-size:0.86rem; color:var(--sf-muted);">
          送出本單不預收任何刷卡訂金；取得預約單號後可一鍵加入富元官方 LINE，由專人確認有機位或成團後再發送付款連結。
        </p>
        <form onsubmit="SF.submitTourInquiry(event)">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.8rem;">
            <div class="field-group">
              <label>預約方式（參加現成梯次／代訂或包團）</label>
              <select id="inqTourId" class="form-select">${depOptions}</select>
            </div>
            <div class="field-group">
              <label>偏好方案</label>
              <select id="inqPlan" class="form-select">
                <option value="方案A 尊榮版 (${it.price_plan_a})" data-price="${it.price_plan_a}">方案 A 尊榮版（${this.fmtMoney(it.price_plan_a)}）</option>
                <option value="方案B 精選版 (${it.price_plan_b})" data-price="${it.price_plan_b}" selected>方案 B 精選版（${this.fmtMoney(it.price_plan_b)}）</option>
              </select>
            </div>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr 0.7fr; gap:0.8rem;">
            <div class="field-group">
              <label>聯絡人姓名 *</label>
              <input type="text" id="inqName" class="form-input" maxlength="40" required placeholder="請輸入姓名" />
            </div>
            <div class="field-group">
              <label>聯絡電話 *</label>
              <input type="text" id="inqPhone" class="form-input" maxlength="25" required placeholder="09xx-xxx-xxx" />
            </div>
            <div class="field-group">
              <label>預計人數 *</label>
              <input type="number" id="inqPax" class="form-input" value="2" min="1" max="80" required />
            </div>
          </div>

          <div class="field-group">
            <label>飲食禁忌、長輩行動協助或希望出發月份備註</label>
            <input type="text" id="inqDiet" class="form-input" maxlength="150" placeholder="例如：2位不吃牛、需安排近電梯洋室雙床房，或希望詢問 11 月賞楓檔期" />
          </div>

          <button type="submit" class="btn-solid" style="width:100%;">免費送出預約卡位單（零預付金）</button>
        </form>
        <div id="inqResultBox" class="booking-result-box"></div>
      </div>
    `;

    document.getElementById("sfTourModal").classList.add("open");
  },

  closeTourModal() {
    document.getElementById("sfTourModal").classList.remove("open");
  },

  async submitTourInquiry(e) {
    e.preventDefault();
    const it = this.state.activeItinerary;
    const planSel = document.getElementById("inqPlan");
    const chosenOpt = planSel.options[planSel.selectedIndex];
    const unitPrice = Number(chosenOpt.dataset.price || it.price_plan_b);
    const tourIdVal = document.getElementById("inqTourId").value;

    const payload = {
      booking_type: "tour_inquiry",
      target_title: it.title,
      tour_id: tourIdVal ? Number(tourIdVal) : null,
      plan_choice: planSel.value,
      unit_price: unitPrice,
      customer_name: document.getElementById("inqName").value.trim(),
      phone: document.getElementById("inqPhone").value.trim(),
      quantity: Number(document.getElementById("inqPax").value || 2),
      dietary_notes: document.getElementById("inqDiet").value.trim(),
      notes: document.getElementById("inqDiet").value.trim(),
      ref_post_id: this.state.refPostId || null,
    };

    const res = await fetch("/api/public/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    const box = document.getElementById("inqResultBox");
    if (data.ok) {
      box.innerHTML = this.renderBookingSuccessHtml(data);
      box.classList.add("show");
      await this.loadCatalog();
    } else {
      box.textContent = data.error || "送出失敗，請稍後再試";
      box.classList.add("show");
    }
  },

  async submitCustomGroupInquiry(e) {
    e.preventDefault();
    const payload = {
      org_or_family_name: document.getElementById("cgOrgName").value.trim(),
      contact_name: document.getElementById("cgContactName").value.trim(),
      phone: document.getElementById("cgPhone").value.trim(),
      est_pax: Number(document.getElementById("cgPax").value || 16),
      preferred_month: document.getElementById("cgMonth").value.trim(),
      target_region: document.getElementById("cgRegion").value,
      budget_per_pax: document.getElementById("cgBudget").value,
      need_briefing: document.getElementById("cgBriefing").checked,
      notes: document.getElementById("cgNotes").value.trim(),
    };
    const res = await fetch("/api/public/custom-group-inquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    const box = document.getElementById("cgResultBox");
    if (data.ok) {
      box.innerHTML = this.renderBookingSuccessHtml({
        order_no: data.inquiry_no,
        message: data.message,
        line_official_url: data.line_official_url,
        line_official_id: data.line_official_id,
      });
      box.classList.add("show");
      document.getElementById("sfCustomGroupForm").reset();
      document.getElementById("cgPax").value = "16";
    } else {
      box.textContent = data.error || "送出失敗，請稍後再試";
      box.classList.add("show");
    }
  },
};

window.addEventListener("DOMContentLoaded", () => {
  SF.init();
});
