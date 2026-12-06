/* ==========================================================================
   富元旅行社內部營運與官網上架管理系統前端邏輯 (static/admin.js v3.0)
   1. PBKDF2 個人帳密登入 + HttpOnly Session + 雙重驗證 X-CSRF-Token
   2. 四階段行程開團單線推進（草稿區 -> 精選行程庫 -> 開團招攬區 -> 完團歷史庫＆營運分析）
   3. 總費用概算 <-> 展開每日細項雙向同步差額對照 + 貼上文字自動歸類
   4. 五角色權限隔離（admin 管理員 vs op / tour_guide / account / marketing）
   ========================================================================== */

const ADM_INCOME_CATS = [
  "團費收款",
  "護照簽證代辦收入",
  "機票同業退佣",
  "同業代售退佣",
  "日本當地退佣回扣",
];

const ADM_EXPENSE_CATS_ADMIN = [
  "航空機票款",
  "日本與國外地接團費",
  "遊覽車與桃機接駁費",
  "保險與簽證規費",
  "聘僱員工薪資與勞健保",
  "哥哥導遊兼IT薪資津貼",
  "羅東門市營運管銷",
  "社群廣告與行銷費",
];

const ADM_EXPENSE_CATS_STAFF = [
  "航空機票款",
  "日本與國外地接團費",
  "遊覽車與桃機接駁費",
  "保險與簽證規費",
];

const ADM_QUICK_REPLIES = {
  passport:
    "您好，富元旅行社位於羅東高中正對面一樓（公正路353號），成人晶片護照新辦或換發每本實收 1,700 元（含政府規費 1,300 元與專人審件代辦費 400 元；購買機票或參團再折抵 100 元），請攜帶身分證正本、兩吋白底近照 2 張與舊護照來店即可辦理。",
  family:
    "您好，本社日本溫泉小包團滿 6 人即可成行，包含宜蘭羅東專車往返桃園機場接送，全程優先安排洋室雙床房並可配合不吃牛或素食需求，歡迎先於官網免預付預約卡位。",
  ticket:
    "您好，富元為交通部核准甲種旅行社，可協助查詢華航、長榮、星宇同業票價及代訂日本當地綠牌包車，請提供預計出發日期與人數以便查價。",
};

const ADM = {
  state: {
    authenticated: false,
    user: null,
    role: "op",
    csrfToken: "",
    devLocalHint: false,
    testAccounts: [],

    sec: "overview",
    stageTab: "draft",
    largeMode: false,
    dailyExpanded: true,

    overview: null,
    itineraries: [],
    tours: [],
    selectedTourId: null,
    tourOrders: [],
    historicalTours: [],
    analytics: null,
    retailOrders: [],
    messages: [],
    activeMsgId: null,
    socialPosts: [],
    customers: [],
    payroll: [],
    accounting: [],
    approvals: [],
    users: [],
    auditLogs: [],
    siteSettings: {},
    logoOptions: [],
    serviceRates: [],
    travelGuides: [],
    guideDestinations: [],
    socialSummary: null,
    suggestedTopics: [],
    selectedBrandPostId: null,
    inlineCardMode: "carousel",
    inlineSlideIdx: 0,
    modalCardMode: "carousel",
    modalSlideIdx: 0,
    modalSlidesDraft: [],
    outreachLists: { passport_expiring: [], line_regulars: [], sms_unawakened: [], counts: {} },
    outreachTab: "listA",
    outreachSmsTpl: "no_url",
    brochureItn: null,
    showFloor: false,
    lastGenRef: "",
    lastGenTheme: "",

    customInquiries: [],
    tourContracts: [],
    roomingTour: null,
    roomingPassengers: [],
    roomingSummary: null,
    settlementSheet: null,
    linePocState: { logs: [], customers: [], contracts: [], guides: [], webhook_info: {} },
    tourAlbums: [],
    selectedAlbumId: null,
    selectedAlbumPhotos: [],
    selectedAlbumObj: null,
    b2bComparisons: [],
  },

  isAdmin() {
    return this.state.role === "admin";
  },

  isFamilyApprover() {
    return this.state.role === "admin" || this.state.role === "tour_guide";
  },

  async init() {
    this.resetSpForm();
    await this.checkAuthAndBoot();
  },

  async checkAuthAndBoot() {
    const res = await fetch("/api/auth/status", { credentials: "same-origin" });
    const data = await res.json();
    this.state.devLocalHint = Boolean(data.dev_local_hint);
    this.state.testAccounts = data.test_accounts || [];
    this.renderDevLoginHints();

    if (data.authenticated && data.user) {
      this.onLoginSuccess(data.user, data.csrf_token);
      await this.refreshAll();
    } else if (this.state.devLocalHint && this.state.testAccounts.length) {
      const defAcc = this.state.testAccounts.find((a) => a.username === "admin") || this.state.testAccounts[0];
      await this.loginWithCreds(defAcc.username, defAcc.password);
    } else {
      this.showLoginGate();
    }
  },

  renderDevLoginHints() {
    const box = document.getElementById("devLocalHintBox");
    const btnWrap = document.getElementById("devRoleButtons");
    const quickWrap = document.getElementById("devQuickSwitchWrap");
    const quickSel = document.getElementById("devRoleQuickSelect");

    if (!this.state.devLocalHint || !this.state.testAccounts.length) {
      if (box) box.style.display = "none";
      if (quickWrap) quickWrap.style.display = "none";
      return;
    }

    if (box) box.style.display = "block";
    if (btnWrap) {
      btnWrap.innerHTML = this.state.testAccounts
        .map(
          (a) =>
            `<button type="button" class="btn btn-sm" onclick="ADM.loginWithCreds('${this.esc(a.username)}', '${this.esc(a.password)}')">${this.esc(a.display_name)}（${this.esc(a.username)}）</button>`
        )
        .join("");
    }
    if (quickWrap && quickSel) {
      quickWrap.style.display = "flex";
      quickSel.innerHTML = this.state.testAccounts
        .map(
          (a) =>
            `<option value="${this.esc(a.username)}">${this.esc(a.username)}｜${this.esc(a.display_name)}</option>`
        )
        .join("");
    }
  },

  showLoginGate(errMsg = "") {
    if (this.state.devLocalHint && this.state.testAccounts.length) {
      const defAcc = this.state.testAccounts.find((a) => a.username === "admin") || this.state.testAccounts[0];
      this.loginWithCreds(defAcc.username, defAcc.password);
      return;
    }
    this.state.authenticated = false;
    const ov = document.getElementById("loginOverlay");
    if (ov) {
      ov.style.display = "flex";
      ov.classList.remove("hidden");
    }
    const errBox = document.getElementById("loginErrorBox");
    if (errBox) {
      if (errMsg) {
        errBox.textContent = errMsg;
        errBox.classList.add("show");
      } else {
        errBox.textContent = "";
        errBox.classList.remove("show");
      }
    }
  },

  onLoginSuccess(user, csrfToken) {
    this.state.authenticated = true;
    this.state.user = user;
    this.state.role = user.role;
    this.state.csrfToken = csrfToken || "";

    const ov = document.getElementById("loginOverlay");
    if (ov) {
      ov.classList.add("hidden");
      ov.style.display = "none";
    }
    const errBox = document.getElementById("loginErrorBox");
    if (errBox) errBox.classList.remove("show");
    document.getElementById("topUserBadge").textContent =
      `${user.display_name}`;

    const quickSel = document.getElementById("devRoleQuickSelect");
    if (quickSel) quickSel.value = user.username;

    this.applyRoleVisibility();
  },

  async submitLogin(e) {
    e.preventDefault();
    const u = document.getElementById("loginUsername").value.trim();
    const p = document.getElementById("loginPassword").value;
    await this.loginWithCreds(u, p);
  },

  async loginWithCreds(username, password) {
    const errBox = document.getElementById("loginErrorBox");
    errBox.classList.remove("show");
    const res = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      errBox.textContent = data.error || "登入失敗，請檢查帳號與密碼";
      errBox.classList.add("show");
      return false;
    }
    document.getElementById("loginPassword").value = "";
    this.onLoginSuccess(data.user, data.csrf_token);
    await this.refreshAll();
    this.notify(`歡迎登入：${data.user.display_name}`);
    return true;
  },

  async quickSwitchDevRole(username) {
    const acc = this.state.testAccounts.find((a) => a.username === username);
    if (!acc) return;
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    await this.loginWithCreds(acc.username, acc.password);
  },

  async logout() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    this.state.csrfToken = "";
    this.state.user = null;
    this.showLoginGate();
  },

  applyRoleVisibility() {
    const adminFlag = this.isAdmin();

    const navSite = document.getElementById("navBtnSiteSettings");
    const subSite = document.getElementById("subPillSiteSettings");
    if (navSite) navSite.style.display = adminFlag ? "flex" : "none";
    if (subSite) subSite.style.display = adminFlag ? "inline-flex" : "none";

    const payrollCard = document.getElementById("payrollCardBox");
    if (payrollCard) payrollCard.style.display = adminFlag ? "block" : "none";

    const anaPanel = document.getElementById("adminAnalyticsPanel");
    if (anaPanel) anaPanel.style.display = adminFlag ? "block" : "none";

    const usrCard = document.getElementById("adminUsersCard");
    if (usrCard) usrCard.style.display = adminFlag ? "block" : "none";

    const audCard = document.getElementById("auditLogsCard");
    if (audCard) audCard.style.display = adminFlag ? "block" : "none";

    const custBtn = document.getElementById("btnExportCustCsv");
    if (custBtn) {
      custBtn.textContent = adminFlag
        ? "整批匯出客戶總表 CSV（admin 已解鎖）"
        : "整批匯出客戶總表 CSV（已鎖定・限 admin）";
    }

    const accBtn = document.getElementById("btnExportAccCsv");
    if (accBtn) {
      accBtn.textContent = adminFlag
        ? "匯出完整損益 CSV（admin 已解鎖）"
        : "匯出完整損益 CSV（已鎖定・限 admin）";
    }

    ["btnExportOutreachSmsCsv", "btnExportOutreachSmsCsv2"].forEach((btnId) => {
      const ob = document.getElementById(btnId);
      if (ob) {
        ob.textContent = adminFlag
          ? "匯出三竹／互動資通簡訊 CSV（admin 已解鎖）"
          : "匯出三竹／互動資通簡訊 CSV（已鎖定・限 admin）";
      }
    });

    const spApiBtn = document.getElementById("btnSaveSpApiSettings");
    if (spApiBtn) {
      spApiBtn.style.display = adminFlag ? "inline-flex" : "none";
    }
    ["spApiMetaPageId", "spApiMetaSuiteUrl", "spApiMetaToken", "spApiLineToken"].forEach((inpId) => {
      const el = document.getElementById(inpId);
      if (el) el.readOnly = !adminFlag;
    });

    if (!adminFlag && this.state.sec === "site-settings") {
      this.switchSec("overview");
    }

    this.renderRbacBanner();
  },

  renderRbacBanner() {
    const box = document.getElementById("rbacStatusBanner");
    if (!box || !this.state.user) return;
    let roleDesc = "";
    if (this.isAdmin()) {
      roleDesc =
        "目前角色：<strong>admin（管理員：老闆・爸爸・哥哥）</strong> — 擁有完整最高權限：已解鎖即時營運損益分析、外聘員工薪資設定、低於 12% 毛利破例簽核、社群議題家人核准放行、三竹舊客簡訊與熟客總表匯出、前台收費與五款標誌切換及資安稽核紀錄。";
    } else if (this.state.role === "tour_guide") {
      roleDesc =
        "目前角色：<strong>tour_guide（家人導遊・哥哥）</strong> — 具備日常互通授權與<strong>「社群議題家人把關核准放行」</strong>權限；公司總淨利、外聘薪資與整批匯出客戶／簡訊名單則鎖定於 admin 帳號操作。";
    } else {
      roleDesc = `目前角色：<strong>${this.esc(this.state.user.role)}（${this.esc(this.state.user.role_label)}）</strong> — 日常作業互通授權（可建草稿、推進 ≥12% 行程上下架、新增社群議題與下載品牌圖卡、回填 7 日成效、執行 LINE 熟客提醒與標記舊客已加 LINE）；社群發佈核准由家人把關，公司淨利、薪資與整批匯出 CSV 鎖定僅限 admin。`;
    }
    box.innerHTML = `<div>${roleDesc}</div><button type="button" class="btn btn-sm" onclick="ADM.switchSec('permissions')">檢視五角色權限與簽核匣</button>`;
  },

  async api(url, options = {}) {
    const headers = {
      "Content-Type": "application/json",
      ...(this.state.csrfToken ? { "X-CSRF-Token": this.state.csrfToken } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers,
    });
    const data = await res.json();
    if (res.status === 401 && !url.startsWith("/api/auth/")) {
      this.showLoginGate(data.error || "登入連線已逾時，請重新登入");
      throw new Error(data.error || "未登入");
    }
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `請求失敗 (${res.status})`);
    }
    return data;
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
    const v = Math.round(Number(n || 0));
    return (v < 0 ? "-NT$ " : "NT$ ") + Math.abs(v).toLocaleString("en-US");
  },

  notify(msg) {
    const stack = document.getElementById("noticeStack");
    while (stack.children.length >= 2) {
      stack.firstElementChild.remove();
    }
    const bar = document.createElement("div");
    bar.className = "notice-bar";
    bar.textContent = msg;
    stack.appendChild(bar);
    setTimeout(() => bar.remove(), 3200);
  },

  openModal(id) {
    document.getElementById(id).classList.add("open");
  },

  closeModal(id) {
    document.getElementById(id).classList.remove("open");
  },

  toggleLargeMode(forceVal) {
    this.state.largeMode =
      typeof forceVal === "boolean" ? forceVal : !this.state.largeMode;
    document.documentElement.classList.toggle("large-mode", this.state.largeMode);
    const btn = document.getElementById("btnAdminLarge");
    btn.classList.toggle("active", this.state.largeMode);
    btn.textContent = this.state.largeMode ? "標準字級" : "大字顯示模式";
  },

  switchSec(sec) {
    if (sec === "site-settings" && !this.isAdmin()) {
      this.notify("權限攔截：前台常設收費與標誌設定僅限管理員 (admin) 操作。");
      return;
    }
    this.state.sec = sec;
    const parentMap = {
      guides: "itineraries",
      albums: "itineraries",
      outreach: "customers",
      "line-poc": "schedule",
      "site-settings": "permissions",
    };
    const navSec = parentMap[sec] || sec;
    document.querySelectorAll(".nav-item, .mnav-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.sec === navSec);
    });
    document.querySelectorAll(".admin-section").forEach((el) => {
      el.classList.toggle("active", el.id === `sec-${sec}`);
    });
  },

  goStage(stageTab) {
    this.switchSec("itineraries");
    this.setStageTab(stageTab);
  },

  setStageTab(tab) {
    this.state.stageTab = tab;
    ["draft", "featured", "recruiting", "history"].forEach((k) => {
      const btn = document.getElementById(`stBtn-${k}`);
      const pane = document.getElementById(`pane-stage-${k}`);
      if (btn) btn.classList.toggle("active", k === tab);
      if (pane) pane.classList.toggle("active", k === tab);
    });
  },

  async refreshAll() {
    if (!this.state.authenticated) return;
    const tasks = [
      this.loadOverview(),
      this.loadItineraries(),
      this.loadGroupTours(),
      this.loadHistoricalTours(),
      this.loadRetailOrders(),
      this.loadMessages(),
      this.loadSocialPosts(),
      this.loadCustomers(),
      this.loadOutreachLists(),
      this.loadAccounting(),
      this.loadApprovals(),
      this.loadTravelGuides(),
      this.loadCustomInquiries(),
      this.loadTourContracts(),
      this.loadTourAlbums(),
      this.loadLinePocState(),
      this.loadB2bComparisons(),
    ];
    if (this.isAdmin()) {
      tasks.push(
        this.loadPayroll(),
        this.loadOperationsAnalytics(),
        this.loadSiteSettings(),
        this.loadUsers(),
        this.loadAuditLogs()
      );
    }
    await Promise.all(tasks);
    this.populateGenTargets();
    this.populateGuideOrderAndTargets();
    this.populateAlbumTourSelects();
    this.renderOverviewLists();
    if (typeof SK2 !== "undefined" && SK2.init) {
      await SK2.init();
    }
  },

  // =========================================================================
  // 1. 營運總覽
  // =========================================================================
  async loadOverview() {
    const data = await this.api("/api/overview");
    this.state.overview = data;
    const ap = data.annual_pnl;
    const mp = data.month_pnl;
    const c = data.counts;

    if (data.masked_financials) {
      document.getElementById("ovAnnualNet").textContent = "僅管理員可見";
      document.getElementById("ovAnnualPct").textContent = "全社稅前淨利潤僅限 admin 管理員檢視";
      document.getElementById("ovAnnualBar").style.width = "0%";
      document.getElementById("ovMonthNet").textContent = "僅管理員可見";
      document.getElementById("ovMonthSub").textContent = `本月證件與票務代辦淨收：${this.fmt(mp.passport_fee_income + mp.ticket_rebate_income)}`;
    } else {
      document.getElementById("ovAnnualNet").textContent = this.fmt(ap.pre_tax_net_profit);
      document.getElementById("ovAnnualPct").textContent =
        `目標達成率 ${ap.target_achievement_pct}%（已扣除聘僱員工薪資勞健保與管銷）`;
      document.getElementById("ovAnnualBar").style.width =
        `${Math.min(100, Math.max(0, ap.target_achievement_pct))}%`;
      document.getElementById("ovMonthNet").textContent = this.fmt(mp.pre_tax_net_profit);
      document.getElementById("ovMonthSub").textContent =
        `本月退佣與證件代辦淨收：${this.fmt(mp.rebate_and_fee_total)}`;
    }

    const soc = data.social_summary || {};
    const ovSocReach = document.getElementById("ovSocialReach");
    const ovSocSub = document.getElementById("ovSocialSub");
    if (ovSocReach) {
      ovSocReach.textContent = `${Number(soc.total_reach || 0).toLocaleString()} 次觸及`;
    }
    if (ovSocSub) {
      ovSocSub.textContent = `累計轉換：${soc.total_conversions || 0} 單｜收藏互動：${soc.total_saves || 0}｜待回填：${soc.needs_7day_metrics || 0} 篇`;
    }

    const pendingTotal = c.pending_web_bookings + c.unread_messages + (c.custom_inquiries_pending || 0);
    document.getElementById("ovPendingCount").textContent = `${pendingTotal} 件待辦`;
    document.getElementById("ovPendingSub").textContent =
      `官網預約 ${c.pending_web_bookings} 筆 ｜ 包團詢價 ${c.custom_inquiries_pending || 0} 筆 ｜ 未讀私訊 ${c.unread_messages} 則`;

    document.getElementById("ovPubStatus").textContent =
      `草稿 ${c.draft_itineraries} ｜ 精選 ${c.featured_itineraries} ｜ 開團 ${c.active_tours}`;
    document.getElementById("ovPassportAlertSub").textContent =
      `護照到期或待補提醒：${c.passport_alerts} 位（急件 ${c.passport_urgent} 位）`;

    document.getElementById("navCntItn").textContent = `${c.draft_itineraries + c.featured_itineraries + c.active_tours}`;
    document.getElementById("navCntInbox").textContent = pendingTotal;
    document.getElementById("navCntPosts").textContent =
      c.posts_need_7day_metrics > 0 ? `${c.social_posts} (${c.posts_need_7day_metrics}待補)` : c.social_posts;
    document.getElementById("navCntCust").textContent = c.customers;
    const outBadge = document.getElementById("navCntOutreach");
    if (outBadge) {
      outBadge.textContent = (c.passport_urgent || 0) + (c.sms_unawakened_customers || 0);
    }
    const gdeBadge = document.getElementById("navCntGuides");
    if (gdeBadge) gdeBadge.textContent = c.travel_guides ?? 0;
    const albBadge = document.getElementById("navCntAlbums");
    if (albBadge) albBadge.textContent = c.tour_albums ?? 0;
    const lpBadge = document.getElementById("navCntLinePoc");
    if (lpBadge) lpBadge.textContent = c.line_poc_messages ?? 0;
    const apprBadge = document.getElementById("navCntAppr");
    if (apprBadge) apprBadge.textContent = `${c.pending_approvals} 待簽`;

    this.renderDeadlineAlertsBanner("ovDeadlineAlertsBox", data.urgent_deadline_alerts || []);
  },

  renderOverviewLists() {
    const toursBox = document.getElementById("ovToursList");
    const tours = this.state.tours || [];
    toursBox.innerHTML = tours
      .slice(0, 4)
      .map((t) => {
        const ok = t.current_pax >= t.min_pax;
        return `
        <div style="padding:0.65rem 0; border-bottom:1px solid var(--ad-line); display:flex; justify-content:space-between; gap:0.75rem; align-items:center;">
          <div>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(t.tour_name)}</div>
            <div style="font-size:0.8rem; color:var(--ad-muted);">${this.esc(t.tour_code)} · ${this.esc(t.departure_date)} 出發 · ${this.esc(t.guide_name)}</div>
          </div>
          <span class="status-text ${ok ? "s-green" : "s-amber"}">
            <span class="s-dot"></span>${ok ? `已成團 (${t.current_pax}/${t.min_pax})` : `差 ${t.remaining_to_min} 人成團`}
          </span>
        </div>`;
      })
      .join("");

    const ordBox = document.getElementById("ovOrdersList");
    const rtl = this.state.retailOrders || [];
    ordBox.innerHTML = rtl
      .slice(0, 4)
      .map(
        (r) => `
        <div style="padding:0.65rem 0; border-bottom:1px solid var(--ad-line); display:flex; justify-content:space-between; gap:0.75rem; align-items:center;">
          <div>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(r.customer_name)} — ${this.esc(r.item_title)}</div>
            <div style="font-size:0.8rem; color:var(--ad-muted);">${this.esc(r.order_no)} · 來源：${this.esc(r.source_platform)} · 電話：${this.esc(r.phone)}</div>
          </div>
          <span class="status-text ${r.status === "待聯繫確認" ? "s-amber" : "s-green"}">
            <span class="s-dot"></span>${this.esc(r.status)}
          </span>
        </div>`
      )
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  // =========================================================================
  // 2. 四階段行程與開團單線推進 (草稿 -> 精選庫 -> 開團招攬 -> 完團歷史＆損益分析)
  // =========================================================================
  async loadItineraries() {
    const data = await this.api("/api/itineraries?stage=ALL");
    this.state.itineraries = data.items || [];
    this.renderStageTables();
  },

  renderStageTables() {
    const drafts = this.state.itineraries.filter((x) => x.stage === "draft");
    let featured = this.state.itineraries.filter((x) => x.stage === "featured");

    document.getElementById("stCntDraft").textContent = drafts.length;
    document.getElementById("stCntFeatured").textContent = featured.length;

    // 階段一：1. 草稿區表格
    const draftBody = document.getElementById("admDraftItnBody");
    if (!drafts.length) {
      draftBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:1.3rem; color:var(--ad-muted);">目前無草稿行程，可點擊右上角「貼上文字自動拆解建檔」或「新增草稿行程」。</td></tr>`;
    } else {
      draftBody.innerHTML = drafts
        .map((it) => {
          const lockedLow = it.below_safe_margin && !it.low_margin_approved && !this.isAdmin();
          const nextBtn = lockedLow
            ? `<button type="button" class="btn btn-sm btn-terra" onclick="ADM.openLowMarginFromItn(${it.id})">毛利 &lt;12%：送 admin 簽核</button>`
            : `<button type="button" class="btn btn-sm btn-green" onclick="ADM.promoteDraftToFeatured(${it.id})">確認定案 → 移入 2. 精選庫</button>`;

          return `
          <tr>
            <td>
              <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(it.title)}</div>
              <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(it.code)} · ${this.esc(it.region)}</div>
            </td>
            <td>
              <div style="font-weight:600;">${this.esc(it.operation_mode)}</div>
              <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(it.wholesaler_source)}</div>
            </td>
            <td>${it.days} 天 ／ 預估 ${it.est_pax || 16} 人</td>
            <td class="num">
              <div>成本 ${this.fmt(it.total_cost_a)}</div>
              <div style="font-size:0.78rem; color:var(--ad-navy);">售價 ${this.fmt(it.price_plan_a)}</div>
            </td>
            <td class="num" style="color:${it.below_safe_margin ? "var(--ad-red)" : "var(--ad-green)"}; font-weight:700;">
              ${it.effective_margin_pct}%
              ${it.below_safe_margin ? `<div style="font-size:0.74rem;">${it.low_margin_approved ? "已獲核准" : "低於 12% 底線"}</div>` : ""}
            </td>
            <td>
              <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">
                <button type="button" class="btn btn-sm" onclick="ADM.openItineraryModal(${it.id})">編輯費用明細</button>
                <button type="button" class="btn btn-sm btn-navy" onclick="ADM.openStandardProposalPdf('${this.esc(it.code)}')">標準行程表 PDF</button>
                <button type="button" class="btn btn-sm" onclick="ADM.openBrochure(${it.id})">A/B雙案單</button>
              </div>
            </td>
            <td>${nextBtn}</td>
          </tr>`;
        })
        .join("");
    }

    // 階段二：2. 精選行程庫表格
    const pubFilter = document.getElementById("admItnPubFilter")?.value || "ALL";
    const q = (document.getElementById("admItnQ")?.value || "").trim().toLowerCase();
    if (pubFilter === "1") featured = featured.filter((x) => x.is_published === 1);
    else if (pubFilter === "0") featured = featured.filter((x) => x.is_published === 0);
    if (q) {
      featured = featured.filter(
        (x) =>
          x.title.toLowerCase().includes(q) ||
          x.code.toLowerCase().includes(q) ||
          (x.selling_points || "").toLowerCase().includes(q)
      );
    }

    const featBody = document.getElementById("admFeaturedItnBody");
    featBody.innerHTML = featured
      .map((it) => {
        const pub = it.is_published === 1;
        return `
        <tr>
          <td>
            <div class="pub-switch ${pub ? "on" : ""}" onclick="ADM.togglePublishItinerary(${it.id}, ${pub ? 0 : 1})">
              <div class="pub-track"><div class="pub-knob"></div></div>
              <span>${pub ? "公開於官網精選區" : "未公開（內部範本）"}</span>
            </div>
          </td>
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(it.title)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(it.code)} · ${this.esc(it.region)} · 滿 ${it.min_pax} 人可包團</div>
          </td>
          <td>
            <div style="font-weight:600;">${this.esc(it.operation_mode)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(it.wholesaler_source)}</div>
          </td>
          <td class="num">
            <div>A案 ${this.fmt(it.price_plan_a)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">B案 ${this.fmt(it.price_plan_b)}</div>
          </td>
          <td class="num" style="color:${it.below_safe_margin ? "var(--ad-red)" : "var(--ad-green)"};">
            <div>${this.fmt(it.true_profit_a)} / 人</div>
            <div style="font-size:0.78rem;">毛利率 ${it.effective_margin_pct}%</div>
          </td>
          <td>
            <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm" onclick="ADM.openItineraryModal(${it.id})">編輯</button>
              <button type="button" class="btn btn-sm btn-navy" onclick="ADM.openStandardProposalPdf('${this.esc(it.code)}')">標準行程表 PDF</button>
              <button type="button" class="btn btn-sm" onclick="ADM.openBrochure(${it.id})">A/B雙案單</button>
              <button type="button" class="btn btn-sm btn-terra" onclick="ADM.quickCreateVipFromItinerary(${it.id})">產出 VIP 手冊</button>
              <button type="button" class="btn btn-sm" onclick="ADM.moveFeaturedToDraft(${it.id})">退回草稿</button>
            </div>
          </td>
          <td>
            <button type="button" class="btn btn-sm btn-navy" onclick="ADM.openCreateDepModal(${it.id})">建立出發梯次 → 3. 開團招攬</button>
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async promoteDraftToFeatured(id) {
    try {
      await this.api(`/api/itineraries/${id}/stage`, {
        method: "PUT",
        body: JSON.stringify({ stage: "featured", is_published: 1 }),
      });
      this.notify("已移入【2. 精選行程庫】並同步公開於官網精選建議專區。");
      await Promise.all([this.loadItineraries(), this.loadOverview()]);
      this.setStageTab("featured");
    } catch (err) {
      this.notify(err.message);
      if (this.isAdmin()) await this.loadAuditLogs();
    }
  },

  async moveFeaturedToDraft(id) {
    await this.api(`/api/itineraries/${id}/stage`, {
      method: "PUT",
      body: JSON.stringify({ stage: "draft", is_published: 0 }),
    });
    this.notify("已退回【1. 草稿區】並自動關閉官網公開顯示。");
    await Promise.all([this.loadItineraries(), this.loadOverview()]);
    this.setStageTab("draft");
  },

  async togglePublishItinerary(id, newPub) {
    try {
      const res = await this.api(`/api/itineraries/${id}/publish`, {
        method: "PUT",
        body: JSON.stringify({ is_published: Boolean(newPub) }),
      });
      this.notify(
        res.item.is_published
          ? `已公開於官網精選建議區：${res.item.title}`
          : `已設為內部保存不公開：${res.item.title}`
      );
      await Promise.all([this.loadItineraries(), this.loadOverview()]);
    } catch (err) {
      this.notify(err.message);
    }
  },

  openLowMarginFromItn(id) {
    const it = this.state.itineraries.find((x) => x.id === id);
    if (!it) return;
    document.getElementById("lmRef").value = it.code;
    document.getElementById("lmPct").value = it.effective_margin_pct;
    document.getElementById("lmTitle").value = `${it.title}（破底價報價簽核申請）`;
    document.getElementById("lmPrice").value = it.price_plan_b || it.price_plan_a;
    document.getElementById("lmCost").value = it.total_cost_b || it.total_cost_a;
    document.getElementById("lmReason").value = "";
    this.openModal("lowMarginModal");
  },

  openCreateDepModal(itnId) {
    const it = this.state.itineraries.find((x) => x.id === itnId);
    if (!it) return;
    document.getElementById("cdItnId").value = it.id;
    document.getElementById("cdTourName").value = `【確定開團招募】${it.title}`;
    const d1 = new Date();
    d1.setDate(d1.getDate() + 35);
    const d2 = new Date(d1);
    d2.setDate(d2.getDate() + Math.max(0, Number(it.days || 5) - 1));
    document.getElementById("cdDepDate").value = d1.toISOString().slice(0, 10);
    document.getElementById("cdRetDate").value = d2.toISOString().slice(0, 10);
    document.getElementById("cdMinPax").value = Math.max(6, Number(it.min_pax || 16));
    document.getElementById("cdMaxPax").value = Math.max(16, Number(it.est_pax || 24));
    document.getElementById("cdPrice").value = it.price_plan_a;
    document.getElementById("cdPublishNow").checked = true;
    this.openModal("createDepModal");
  },

  async submitCreateDeparture(e) {
    e.preventDefault();
    const itnId = Number(document.getElementById("cdItnId").value);
    try {
      const res = await this.api(`/api/itineraries/${itnId}/create-departure`, {
        method: "POST",
        body: JSON.stringify({
          tour_name: document.getElementById("cdTourName").value.trim(),
          departure_date: document.getElementById("cdDepDate").value,
          return_date: document.getElementById("cdRetDate").value,
          min_pax: Number(document.getElementById("cdMinPax").value || 16),
          max_pax: Number(document.getElementById("cdMaxPax").value || 24),
          unit_price: Number(document.getElementById("cdPrice").value || 41800),
          guide_name: document.getElementById("cdGuide").value.trim(),
          is_published: document.getElementById("cdPublishNow").checked,
        }),
      });
      this.closeModal("createDepModal");
      this.state.selectedTourId = res.item?.id || this.state.selectedTourId;
      this.notify(`已建立出發梯次 ${res.item?.tour_code} 並推進至【3. 開團招攬區】。`);
      await Promise.all([this.loadGroupTours(), this.loadOverview()]);
      this.setStageTab("recruiting");
    } catch (err) {
      this.notify(err.message);
    }
  },

  // =========================================================================
  // 2B. 總費用概算 <-> 展開每日細項雙向同步 ＋ 文字貼上自動拆解
  // =========================================================================
  openWholesalerPasteModal() {
    this.openModal("wholesalerPasteModal");
  },

  async parseWholesalerToForm() {
    const raw_text = document.getElementById("wsRawText").value;
    const operation_mode = document.getElementById("wsModeSelect").value;
    const wholesaler_source = document.getElementById("wsSourceNote").value;

    const res = await this.api("/api/itineraries/parse-text", {
      method: "POST",
      body: JSON.stringify({ raw_text, operation_mode, wholesaler_source }),
    });
    const p = res.parsed;
    this.closeModal("wholesalerPasteModal");

    this.openItineraryModal(null, "draft");
    document.getElementById("admItnModalTitle").textContent = `貼上文字自動歸類建檔（引擎：${p.parser_engine}）`;
    document.getElementById("itnTitle").value = p.title;
    document.getElementById("itnRegion").value = p.region;
    document.getElementById("itnOpMode").value = p.operation_mode;
    document.getElementById("itnWsSource").value = p.wholesaler_source;
    document.getElementById("itnDays").value = p.days || p.daily_plan.length;
    document.getElementById("itnManualTotal").value = p.manual_total_cost;
    document.getElementById("itnFlight").value = p.cost_flight;
    document.getElementById("itnHotel").value = p.cost_hotel;
    document.getElementById("itnMeals").value = p.cost_meals;
    document.getElementById("itnTransCost").value = p.cost_transport;
    document.getElementById("itnIns").value = p.cost_insurance;
    document.getElementById("itnRebate").value = p.est_rebate_per_pax;
    document.getElementById("itnPriceA").value = p.price_hint;
    document.getElementById("itnPriceB").value = Math.max(0, p.price_hint - 3000);
    document.getElementById("itnPlanA").value = "已自動清除上游品牌字樣，轉換為富元專屬服務規格";
    document.getElementById("itnPlanB").value = "超值住宿餐標彈性方案";
    document.getElementById("itnSelling").value = "貼上文字智慧拆解完成，下方已逐日填入對應預估費用。";

    const dayWrap = document.getElementById("admDailyRows");
    dayWrap.innerHTML = "";
    (p.daily_plan || []).forEach((d) => this.addDayRow(d));
    this.recalcItnMargin();
    this.notify(`已完成文字拆解（共 ${p.daily_plan.length} 天）並自動填入每日費用明細。`);
  },

  openItineraryModal(id = null, defaultStage = "draft") {
    document.getElementById("itnId").value = id || "";
    const dayWrap = document.getElementById("admDailyRows");
    dayWrap.innerHTML = "";
    this.state.dailyExpanded = true;
    dayWrap.style.display = "flex";

    if (id) {
      const it = this.state.itineraries.find((x) => x.id === id);
      if (!it) return;
      document.getElementById("admItnModalTitle").textContent = `編輯行程與費用明細：${it.code}`;
      document.getElementById("itnCode").value = it.code;
      document.getElementById("itnTitle").value = it.title;
      document.getElementById("itnStage").value = it.stage || "draft";
      document.getElementById("itnOpMode").value = it.operation_mode || "自組訂房地接";
      document.getElementById("itnWsSource").value = it.wholesaler_source || "富元自組";
      document.getElementById("itnRegion").value = it.region;
      document.getElementById("itnCategory").value = it.category;
      document.getElementById("itnDays").value = it.days;
      document.getElementById("itnMinPax").value = it.min_pax;
      document.getElementById("itnEstPax").value = it.est_pax || 16;
      document.getElementById("itnPublished").checked = Boolean(it.is_published);
      document.getElementById("itnTransfer").checked = Boolean(it.luodong_transfer);
      document.getElementById("itnManualTotal").value = it.manual_total_cost || it.total_cost_a;
      document.getElementById("itnFlight").value = it.cost_flight;
      document.getElementById("itnHotel").value = it.cost_hotel;
      document.getElementById("itnMeals").value = it.cost_meals;
      document.getElementById("itnTransCost").value = it.cost_transport;
      document.getElementById("itnIns").value = it.cost_insurance;
      document.getElementById("itnRebate").value = it.est_rebate_per_pax;
      document.getElementById("itnPriceA").value = it.price_plan_a;
      document.getElementById("itnPriceB").value = it.price_plan_b;
      document.getElementById("itnDiffB").value = it.cost_plan_b_diff;
      document.getElementById("itnPlanA").value = it.plan_a_highlights;
      document.getElementById("itnPlanB").value = it.plan_b_highlights;
      document.getElementById("itnSelling").value = it.selling_points;
      document.getElementById("itnOrigPrice").value = it.original_price || (it.price_plan_a + 3000);
      document.getElementById("itnEarlyPrice").value = it.early_bird_price || it.price_plan_a;
      document.getElementById("itnThemeTag").value = it.theme_tag || "溫泉慢旅";
      document.getElementById("itnDepMonths").value = it.departure_months || "3,4,5,10,11";
      document.getElementById("itnCoverUrl").value = it.cover_image_url || "";
      document.getElementById("itnInclusions").value = it.inclusions || "";
      document.getElementById("itnExclusions").value = it.exclusions || "";
      const fls = Array.isArray(it.flights) ? it.flights : [];
      document.getElementById("itnFlightOut").value = fls[0] ? `${fls[0].airline_flight || ""}｜${fls[0].schedule || ""}` : "";
      document.getElementById("itnFlightBack").value = fls[1] ? `${fls[1].airline_flight || ""}｜${fls[1].schedule || ""}` : "";
      (it.daily_plan || []).forEach((d) => this.addDayRow(d));
    } else {
      document.getElementById("admItnForm").reset();
      document.getElementById("itnId").value = "";
      document.getElementById("itnStage").value = defaultStage;
      document.getElementById("itnPublished").checked = false;
      document.getElementById("itnManualTotal").value = 33000;
      document.getElementById("itnOrigPrice").value = 46800;
      document.getElementById("itnEarlyPrice").value = 43800;
      document.getElementById("itnFlightOut").value = "";
      document.getElementById("itnFlightBack").value = "";
      document.getElementById("itnCoverUrl").value = "./static/images/tours/kumamoto.jpg";
      document.getElementById("admItnModalTitle").textContent = "新增行程草稿（支援上方總額概算與下方每日細項雙向同步）";
      this.addDayRow({
        day: 1,
        title: "羅東門市集合專車 — 桃園機場 — 抵達日本溫泉鄉",
        breakfast: "門市早點",
        lunch: "機上套餐",
        dinner: "溫泉會席料理",
        hotel: "當地百選溫泉大飯店",
        desc: "專車直達機場免搬行李。",
        hotel_cost: 3600,
        meal_cost: 1300,
        transport_cost: 900,
        ticket_misc_cost: 200,
      });
    }
    this.recalcItnMargin();
    this.openModal("itineraryModal");
  },

  toggleDailyCostExpand() {
    this.state.dailyExpanded = !this.state.dailyExpanded;
    document.getElementById("admDailyRows").style.display = this.state.dailyExpanded ? "flex" : "none";
  },

  addDayRow(d = null) {
    const wrap = document.getElementById("admDailyRows");
    const n = wrap.children.length + 1;
    const item = d || {
      day: n,
      title: "",
      desc: "",
      breakfast: "飯店早餐",
      lunch: "在地風味御膳",
      dinner: "溫泉晚宴",
      hotel: "溫泉大飯店",
      hotel_cost: 3200,
      meal_cost: 1200,
      transport_cost: 850,
      ticket_misc_cost: 250,
    };

    const row = document.createElement("div");
    row.className = "day-edit-row";
    row.style.cssText =
      "border:1px solid var(--ad-line); padding:0.7rem; border-radius:4px; background:#FAF8F4;";
    row.innerHTML = `
      <div style="display:grid; grid-template-columns:62px 1.6fr 1fr 1fr; gap:0.45rem; margin-bottom:0.45rem; align-items:center;">
        <strong style="color:var(--ad-navy-dark);">Day ${n}</strong>
        <input type="text" class="ctrl d-title" placeholder="當日行程動線標題" value="${this.esc(item.title)}" />
        <input type="text" class="ctrl d-h" placeholder="當晚住宿飯店" value="${this.esc(item.hotel)}" />
        <input type="text" class="ctrl d-desc" placeholder="補充說明（選填）" value="${this.esc(item.desc || "")}" />
      </div>
      <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:0.45rem; margin-bottom:0.45rem;">
        <input type="text" class="ctrl d-b" placeholder="早餐" value="${this.esc(item.breakfast)}" />
        <input type="text" class="ctrl d-l" placeholder="午餐" value="${this.esc(item.lunch)}" />
        <input type="text" class="ctrl d-d" placeholder="晚餐" value="${this.esc(item.dinner)}" />
      </div>
      <div style="display:grid; grid-template-columns:repeat(4, 1fr) auto; gap:0.45rem; align-items:end; padding-top:0.4rem; border-top:1px dashed var(--ad-line);">
        <div class="f-field"><label style="font-size:0.74rem;">當日住宿費</label><input type="number" class="ctrl d-c-hotel" value="${Number(item.hotel_cost || 0)}" oninput="ADM.recalcItnMargin()" /></div>
        <div class="f-field"><label style="font-size:0.74rem;">當日餐食費</label><input type="number" class="ctrl d-c-meal" value="${Number(item.meal_cost || 0)}" oninput="ADM.recalcItnMargin()" /></div>
        <div class="f-field"><label style="font-size:0.74rem;">當地車資</label><input type="number" class="ctrl d-c-trans" value="${Number(item.transport_cost || 0)}" oninput="ADM.recalcItnMargin()" /></div>
        <div class="f-field"><label style="font-size:0.74rem;">門票雜支</label><input type="number" class="ctrl d-c-misc" value="${Number(item.ticket_misc_cost || 0)}" oninput="ADM.recalcItnMargin()" /></div>
        <button type="button" class="btn btn-sm btn-danger-text" onclick="this.closest('.day-edit-row').remove(); ADM.recalcItnMargin();">移除此日</button>
      </div>
    `;
    wrap.appendChild(row);
    document.getElementById("itnDays").value = wrap.children.length;
  },

  onManualTotalInput() {
    // 若分類細項皆為 0，允許草稿直接用概算總成本試算毛利；同時即時更新差額對照
    this.recalcItnMargin();
  },

  computeDailyBreakdownTotals() {
    let sumHotel = 0;
    let sumMeal = 0;
    let sumTransMisc = 0;
    document.querySelectorAll("#admDailyRows .day-edit-row").forEach((r) => {
      sumHotel += Number(r.querySelector(".d-c-hotel")?.value || 0);
      sumMeal += Number(r.querySelector(".d-c-meal")?.value || 0);
      sumTransMisc +=
        Number(r.querySelector(".d-c-trans")?.value || 0) +
        Number(r.querySelector(".d-c-misc")?.value || 0);
    });
    const fl = Number(document.getElementById("itnFlight").value || 0);
    const ins = Number(document.getElementById("itnIns").value || 0);
    return {
      sumHotel,
      sumMeal,
      sumTransMisc,
      fl,
      ins,
      dailyPlusSharedTotal: fl + ins + sumHotel + sumMeal + sumTransMisc,
    };
  },

  syncDailyToTotalCost() {
    const dt = this.computeDailyBreakdownTotals();
    document.getElementById("itnHotel").value = dt.sumHotel;
    document.getElementById("itnMeals").value = dt.sumMeal;
    document.getElementById("itnTransCost").value = dt.sumTransMisc;
    this.recalcItnMargin();
    this.notify("已將下方每日明細加總同步至上方費用欄位，並保留原手填概算供差額對照。");
  },

  recalcItnMargin() {
    const manualTot = Number(document.getElementById("itnManualTotal")?.value || 0);
    const dt = this.computeDailyBreakdownTotals();
    const diff = dt.dailyPlusSharedTotal - manualTot;
    const diffStr =
      diff === 0 ? "無差額 (NT$ 0)" : diff > 0 ? `+${this.fmt(diff)}（明細較概算高）` : `${this.fmt(diff)}（明細較概算省）`;

    const cmpEl = document.getElementById("itnSyncCompareText");
    if (cmpEl) {
      cmpEl.innerHTML = `原手填概算總成本：<strong>${this.fmt(manualTot)}</strong> ｜ 下方每日明細＋機票保險加總：<strong>${this.fmt(dt.dailyPlusSharedTotal)}</strong> ｜ 差額對照：<strong style="color:${diff > 0 ? "var(--ad-terra)" : "var(--ad-green)"};">${diffStr}</strong>`;
    }

    const itemizedCost =
      Number(document.getElementById("itnFlight").value || 0) +
      Number(document.getElementById("itnHotel").value || 0) +
      Number(document.getElementById("itnMeals").value || 0) +
      Number(document.getElementById("itnTransCost").value || 0) +
      Number(document.getElementById("itnIns").value || 0);

    const costA = itemizedCost > 0 ? itemizedCost : manualTot;
    const costB = Math.max(0, costA + Number(document.getElementById("itnDiffB").value || 0));
    const pA = Number(document.getElementById("itnPriceA").value || 0);
    const pB = Number(document.getElementById("itnPriceB").value || 0);
    const reb = Number(document.getElementById("itnRebate").value || 0);

    const gpA = pA - costA + reb;
    const mA = pA > 0 ? ((gpA / pA) * 100).toFixed(1) : "0.0";
    const gpB = pB - costB + reb;
    const mB = pB > 0 ? ((gpB / pB) * 100).toFixed(1) : "0.0";
    const minMargin = pB > 0 ? Math.min(Number(mA), Number(mB)) : Number(mA);
    const isLowMargin = minMargin < 12;

    const previewEl = document.getElementById("itnMarginPreview");
    const btnAppr = document.getElementById("btnSubmitLowMarginAppr");

    if (isLowMargin) {
      previewEl.style.background = "#FDF2F2";
      previewEl.style.borderColor = "#F3B8B4";
      previewEl.style.color = "var(--ad-red)";
      previewEl.textContent =
        `低毛利警示：方案A實賺 ${this.fmt(gpA)}（${mA}%）｜方案B實賺 ${this.fmt(gpB)}（${mB}%）— 低於 12% 安全底線，一般角色僅可存為草稿或送管理員簽核。`;
      if (btnAppr) btnAppr.style.display = this.isAdmin() ? "none" : "inline-flex";
    } else {
      previewEl.style.background = "#EDF6F3";
      previewEl.style.borderColor = "#A7D7C9";
      previewEl.style.color = "#164E3E";
      previewEl.textContent =
        `成本核算總額：${this.fmt(costA)} ／ 方案 A 實賺：${this.fmt(gpA)}（毛利率 ${mA}%） ／ 方案 B 實賺：${this.fmt(gpB)}（毛利率 ${mB}%）— 符合 ≥12% 安全標準`;
      if (btnAppr) btnAppr.style.display = "none";
    }
  },

  async submitItineraryForApproval() {
    const code = document.getElementById("itnCode").value.trim() || "ITN-DRAFT";
    const title = document.getElementById("itnTitle").value.trim() || "低毛利行程報價申請";
    const pB = Number(document.getElementById("itnPriceB").value || document.getElementById("itnPriceA").value || 0);
    const costA =
      Number(document.getElementById("itnFlight").value || 0) +
      Number(document.getElementById("itnHotel").value || 0) +
      Number(document.getElementById("itnMeals").value || 0) +
      Number(document.getElementById("itnTransCost").value || 0) +
      Number(document.getElementById("itnIns").value || 0);
    const reb = Number(document.getElementById("itnRebate").value || 0);
    const effCost = Math.max(0, costA - reb);
    const pct = pB > 0 ? Number((((pB - effCost) / pB) * 100).toFixed(1)) : 0;

    await this.api("/api/approvals", {
      method: "POST",
      body: JSON.stringify({
        item_ref: code,
        title,
        proposed_price: pB,
        est_cost: effCost,
        margin_pct: pct,
        reason: "報價毛利率低於 12% 底線，送請管理員 (admin) 審核是否破例核准放行。",
      }),
    });
    this.closeModal("itineraryModal");
    this.notify("已送出破底價簽核申請，請管理員於權限與簽核專頁裁示。");
    await this.refreshAll();
    this.switchSec("permissions");
  },

  async saveItinerary(e) {
    e.preventDefault();
    const id = document.getElementById("itnId").value;
    const daily_plan = Array.from(
      document.querySelectorAll("#admDailyRows .day-edit-row")
    ).map((r, i) => ({
      day: i + 1,
      title: r.querySelector(".d-title").value.trim(),
      desc: r.querySelector(".d-desc").value.trim(),
      breakfast: r.querySelector(".d-b").value.trim(),
      lunch: r.querySelector(".d-l").value.trim(),
      dinner: r.querySelector(".d-d").value.trim(),
      hotel: r.querySelector(".d-h").value.trim(),
      hotel_cost: Number(r.querySelector(".d-c-hotel").value || 0),
      meal_cost: Number(r.querySelector(".d-c-meal").value || 0),
      transport_cost: Number(r.querySelector(".d-c-trans").value || 0),
      ticket_misc_cost: Number(r.querySelector(".d-c-misc").value || 0),
    }));

    const payload = {
      code: document.getElementById("itnCode").value.trim(),
      title: document.getElementById("itnTitle").value.trim(),
      stage: document.getElementById("itnStage").value,
      operation_mode: document.getElementById("itnOpMode").value,
      wholesaler_source: document.getElementById("itnWsSource").value.trim(),
      region: document.getElementById("itnRegion").value,
      category: document.getElementById("itnCategory").value.trim(),
      days: Number(document.getElementById("itnDays").value || daily_plan.length || 5),
      min_pax: Number(document.getElementById("itnMinPax").value || 6),
      est_pax: Number(document.getElementById("itnEstPax").value || 16),
      is_published: document.getElementById("itnPublished").checked,
      luodong_transfer: document.getElementById("itnTransfer").checked,
      manual_total_cost: Number(document.getElementById("itnManualTotal").value || 0),
      cost_flight: Number(document.getElementById("itnFlight").value || 0),
      cost_hotel: Number(document.getElementById("itnHotel").value || 0),
      cost_meals: Number(document.getElementById("itnMeals").value || 0),
      cost_transport: Number(document.getElementById("itnTransCost").value || 0),
      cost_insurance: Number(document.getElementById("itnIns").value || 0),
      est_rebate_per_pax: Number(document.getElementById("itnRebate").value || 0),
      price_plan_a: Number(document.getElementById("itnPriceA").value || 0),
      price_plan_b: Number(document.getElementById("itnPriceB").value || 0),
      cost_plan_b_diff: Number(document.getElementById("itnDiffB").value || -3500),
      plan_a_highlights: document.getElementById("itnPlanA").value.trim(),
      plan_b_highlights: document.getElementById("itnPlanB").value.trim(),
      selling_points: document.getElementById("itnSelling").value.trim(),
      original_price: Number(document.getElementById("itnOrigPrice")?.value || 0),
      early_bird_price: Number(document.getElementById("itnEarlyPrice")?.value || 0),
      theme_tag: document.getElementById("itnThemeTag")?.value || "溫泉慢旅",
      departure_months: document.getElementById("itnDepMonths")?.value.trim() || "3,4,5,10,11",
      cover_image_url: document.getElementById("itnCoverUrl")?.value.trim() || "",
      inclusions: document.getElementById("itnInclusions")?.value.trim() || "",
      exclusions: document.getElementById("itnExclusions")?.value.trim() || "",
      flights: this.parseFlightInputsToList(),
      daily_plan,
    };

    if (id) {
      await this.api(`/api/itineraries/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      this.notify("行程資料與每日費用明細已更新。");
    } else {
      await this.api("/api/itineraries", { method: "POST", body: JSON.stringify(payload) });
      this.notify("新行程已儲存。");
    }
    this.closeModal("itineraryModal");
    await Promise.all([this.loadItineraries(), this.loadOverview()]);
  },

  openTopBrochure() {
    const feat = this.state.itineraries.find((x) => x.stage === "featured") || this.state.itineraries[0];
    if (feat) this.openBrochure(feat.id);
  },

  openBrochure(id) {
    const it = this.state.itineraries.find((x) => x.id === id);
    if (!it) return;
    this.state.brochureItn = it;
    this.state.showFloor = false;
    this.renderBrochure();
    this.openModal("brochureModal");
  },

  toggleBrochureFloor() {
    this.state.showFloor = !this.state.showFloor;
    this.renderBrochure();
  },

  renderBrochure() {
    const it = this.state.brochureItn;
    if (!it) return;
    const floorA = Math.ceil((it.total_cost_a - it.est_rebate_per_pax) / 0.88 / 100) * 100;
    const floorB = Math.ceil((it.total_cost_b - it.est_rebate_per_pax) / 0.88 / 100) * 100;

    const floorNote = this.state.showFloor
      ? `<div class="no-print guardrail-box">
          <strong>內部業務議價參考（列印時自動隱藏，客人不會看見）：</strong><br />
          作業模式：${this.esc(it.operation_mode)}（${this.esc(it.wholesaler_source)}）<br />
          方案 A 單人實賺 ${this.fmt(it.true_profit_a)}（12% 毛利最低底價：${this.fmt(floorA)}）｜
          方案 B 單人實賺 ${this.fmt(it.true_profit_b)}（12% 毛利最低底價：${this.fmt(floorB)}）
        </div>`
      : "";

    const samePrice = it.price_plan_a === it.price_plan_b;
    const pricingHtml = samePrice
      ? `<div style="border:1px solid var(--ad-line); padding:1rem 1.25rem; border-radius:4px; margin-bottom:1.2rem; background:#FAF8F4;">
          <div style="font-size:0.86rem; color:var(--ad-muted); font-weight:700;">專案優惠團費（滿 ${it.min_pax} 人成行）</div>
          <div style="font-size:1.75rem; font-weight:800; color:var(--ad-navy-dark); margin:0.2rem 0;">${this.fmt(it.price_plan_a)} <small style="font-size:0.9rem; font-weight:400;">/ 每人含稅</small></div>
          <div>${this.esc(it.plan_a_highlights)}</div>
        </div>`
      : `<div class="f-grid" style="margin-bottom:1.2rem;">
          <div style="border:2px solid var(--ad-navy); padding:1rem 1.2rem; border-radius:4px;">
            <div style="font-size:0.86rem; font-weight:700; color:var(--ad-terra);">方案 A：尊榮住宿餐標版</div>
            <div style="font-size:1.65rem; font-weight:800; color:var(--ad-navy-dark); margin:0.2rem 0;">${this.fmt(it.price_plan_a)} <small style="font-size:0.88rem; font-weight:400;">/ 每人</small></div>
            <div style="font-size:0.92rem;">${this.esc(it.plan_a_highlights)}</div>
          </div>
          <div style="border:1px solid var(--ad-line); padding:1rem 1.2rem; border-radius:4px;">
            <div style="font-size:0.86rem; font-weight:700; color:var(--ad-navy);">方案 B：超值精選回饋版</div>
            <div style="font-size:1.65rem; font-weight:800; color:var(--ad-navy-dark); margin:0.2rem 0;">${this.fmt(it.price_plan_b)} <small style="font-size:0.88rem; font-weight:400;">/ 每人</small></div>
            <div style="font-size:0.92rem;">${this.esc(it.plan_b_highlights)}</div>
          </div>
        </div>`;

    const daysHtml = (it.daily_plan || [])
      .map(
        (d) => `
        <div style="padding:0.85rem 1rem; border:1px solid var(--ad-line); border-left:4px solid var(--ad-navy); border-radius:4px; margin-bottom:0.6rem;">
          <div style="font-weight:700; font-size:1.02rem; color:var(--ad-navy-dark); margin-bottom:0.25rem;">第 ${d.day} 天｜${this.esc(d.title)}</div>
          ${d.desc ? `<div style="font-size:0.9rem; color:var(--ad-muted); margin-bottom:0.35rem;">${this.esc(d.desc)}</div>` : ""}
          <div style="font-size:0.88rem; font-weight:600; color:var(--ad-green);">
            早餐：${this.esc(d.breakfast)} ｜ 午餐：${this.esc(d.lunch)} ｜ 晚餐：${this.esc(d.dinner)} ｜ 住宿：${this.esc(d.hotel)}
          </div>
        </div>`
      )
      .join("");

    document.getElementById("brochureContent").innerHTML = `
      ${floorNote}
      <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid var(--ad-navy); padding-bottom:1rem; margin-bottom:1.1rem; gap:1rem; flex-wrap:wrap;">
        <div style="display:flex; align-items:center; gap:0.85rem;">
          <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅行社標誌" style="width:52px; height:52px;" />
          <div>
            <div style="font-family:var(--ad-serif); font-size:1.45rem; font-weight:700; color:var(--ad-navy-dark);">富元旅行社有限公司 · 旅遊行程建議書</div>
            <div style="font-size:0.84rem; color:var(--ad-muted);">交觀甲第 5968 號 ｜ 宜蘭縣羅東鎮公正路 353 號 1 樓（羅東高中正對面） ｜ 專線：03-9616980</div>
          </div>
        </div>
        <div style="text-align:right; font-size:0.84rem; color:var(--ad-muted);">
          行程編號：${this.esc(it.code)}<br />全程天數：${it.days} 天 ${Math.max(1, it.days - 1)} 夜
        </div>
      </div>

      <h2 style="font-family:var(--ad-serif); font-size:1.6rem; color:var(--ad-navy-dark); margin:0 0 0.5rem;">${this.esc(it.title)}</h2>
      <p style="margin:0 0 1rem; color:var(--ad-muted); font-size:0.95rem;">
        ${it.luodong_transfer ? "專屬接駁：包含羅東高中對面富元門市集合往返桃園國際機場專車接送。 " : ""}${this.esc(it.selling_points)}
      </p>

      ${pricingHtml}
      <h3 style="font-size:1.1rem; color:var(--ad-navy-dark); margin:0.8rem 0 0.6rem;">每日行程與餐宿表</h3>
      ${daysHtml}
      <div style="margin-top:1.1rem; padding-top:0.8rem; border-top:1px solid var(--ad-line); font-size:0.84rem; color:var(--ad-muted); display:flex; justify-content:space-between; flex-wrap:wrap;">
        <span>全團依法投保旅行業責任保險（500萬意外險＋20萬意外醫療險）及履約保證保險</span>
        <span>富元旅行社（統一編號：16409828）誠摯為您服務</span>
      </div>
    `;
  },

  // =========================================================================
  // 2C. 階段三：開團招攬區 (3. 開團招攬區) ＋ 階段四：完團歷史庫＆營運損益分析
  // =========================================================================
  async loadGroupTours() {
    const data = await this.api("/api/group-tours");
    this.state.tours = data.items || [];
    document.getElementById("stCntRecruiting").textContent = this.state.tours.length;

    if (
      !this.state.selectedTourId ||
      !this.state.tours.some((t) => t.id === this.state.selectedTourId)
    ) {
      this.state.selectedTourId = this.state.tours[0]?.id || null;
    }
    this.renderGroupTours();
    if (this.state.selectedTourId) {
      await this.loadTourOrders(this.state.selectedTourId);
    }
  },

  renderGroupTours() {
    const allUrgent = [];
    (this.state.tours || []).forEach((t) => {
      (t.urgent_deadline_alerts || []).forEach((a) => allUrgent.push(a));
    });
    allUrgent.sort((a, b) => (a.days_left ?? 999) - (b.days_left ?? 999));
    this.renderDeadlineAlertsBanner("recDeadlineAlertsBox", allUrgent);

    const tbody = document.getElementById("admToursBody");
    tbody.innerHTML = this.state.tours
      .map((t) => {
        const selected = t.id === this.state.selectedTourId;
        const confirmed = t.current_pax >= t.min_pax;
        const pub = Number(t.is_published ?? 1) === 1;
        const dls = (t.deadlines || [])
          .map((d) => {
            const cls = d.done ? "done" : d.urgent ? "urgent" : "";
            const dayTxt = d.done ? "已完成" : d.days_left < 0 ? `逾期${Math.abs(d.days_left)}天` : `剩${d.days_left}天`;
            return `<label class="dl-pill ${cls}" onclick="event.stopPropagation();" title="${this.esc(d.label)}：${this.esc(d.date)}">
              <input type="checkbox" ${d.done ? "checked" : ""} onchange="ADM.toggleTourDeadlineDone(${t.id}, '${d.key}', this.checked)" />
              <span>${this.esc(d.label.replace("死線", ""))} (${dayTxt})</span>
            </label>`;
          })
          .join("");
        return `
        <tr style="${selected ? "background:#EEF4FA;" : ""} cursor:pointer;" onclick="ADM.selectTour(${t.id})">
          <td onclick="event.stopPropagation();">
            <div class="pub-switch ${pub ? "on" : ""}" onclick="ADM.togglePublishTour(${t.id}, ${pub ? 0 : 1})">
              <div class="pub-track"><div class="pub-knob"></div></div>
              <span>${pub ? "公開招攬中" : "暫停公開"}</span>
            </div>
          </td>
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(t.tour_name)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(t.tour_code)} · ${this.esc(t.operation_mode || "自組團體")}${t.settlement_locked ? " · [已結團鎖帳]" : ""}</div>
            <div style="display:flex; gap:0.3rem; flex-wrap:wrap; margin-top:0.32rem;">${dls}</div>
          </td>
          <td style="white-space:nowrap;">${this.esc(t.departure_date)}<br/><span style="font-size:0.78rem; color:var(--ad-muted);">至 ${this.esc(t.return_date)}</span></td>
          <td>${this.esc(t.guide_name)}</td>
          <td>
            <span class="status-text ${confirmed ? "s-green" : "s-amber"}">
              <span class="s-dot"></span>${t.current_pax} / ${t.min_pax} 人（${confirmed ? "確定出團" : `差 ${t.remaining_to_min} 人`}）
            </span>
          </td>
          <td class="num">
            <div>${this.fmt(t.unit_price)}</div>
            <div style="font-size:0.76rem; color:var(--ad-green);">毛利 ${t.margin_pct}%</div>
          </td>
          <td onclick="event.stopPropagation();">
            <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm" onclick="ADM.openGroupTourModal(${t.id})">編輯／死線</button>
              <button type="button" class="btn btn-sm btn-navy" onclick="ADM.openRoomingModal(${t.id})">分房護照表</button>
              <button type="button" class="btn btn-sm" onclick="ADM.openStandardProposalPdf('${this.esc(t.tour_code)}')">標準行程表 PDF</button>
              <button type="button" class="btn btn-sm" onclick="ADM.openTourSettlement('${this.esc(t.tour_code)}')">預決算損益單</button>
              <button type="button" class="btn btn-sm" onclick="ADM.quickCreateVipFromTour(${t.id})">隨身手冊</button>
              <button type="button" class="btn btn-sm btn-terra" onclick="ADM.archiveGroupTour(${t.id})">完團歸檔</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async togglePublishTour(tid, newPub) {
    try {
      await this.api(`/api/group-tours/${tid}/publish`, {
        method: "PUT",
        body: JSON.stringify({ is_published: Boolean(newPub) }),
      });
      this.notify(newPub ? "已公開顯示於官網近期確定開團專區。" : "已自官網近期開團專區隱藏。");
      await this.loadGroupTours();
    } catch (err) {
      this.notify(err.message);
    }
  },

  async archiveGroupTour(tid) {
    const res = await this.api(`/api/group-tours/${tid}/archive`, {
      method: "POST",
      body: "{}",
    });
    this.notify(`已將梯次 ${res.archived_tour_code} 歸檔至【4. 完團歷史庫】。`);
    await Promise.all([
      this.loadGroupTours(),
      this.loadHistoricalTours(),
      this.loadOverview(),
      ...(this.isAdmin() ? [this.loadOperationsAnalytics()] : []),
    ]);
    this.setStageTab("history");
  },

  async loadHistoricalTours() {
    const year = document.getElementById("admHistYear")?.value || "ALL";
    const region = document.getElementById("admHistRegion")?.value || "ALL";
    const q = (document.getElementById("admHistQ")?.value || "").trim();
    const params = new URLSearchParams({ year, region, q });
    const data = await this.api(`/api/historical-tours?${params.toString()}`);
    this.state.historicalTours = data.items || [];
    document.getElementById("stCntHistory").textContent = this.state.historicalTours.length;

    const tbody = document.getElementById("admHistoryBody");
    if (!this.state.historicalTours.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:1.2rem; color:var(--ad-muted);">查無符合條件之歷年完團紀錄。</td></tr>`;
      return;
    }

    tbody.innerHTML = this.state.historicalTours
      .map((h) => {
        const profitCell = data.masked_profit
          ? `<span style="font-size:0.8rem; color:var(--ad-muted);">僅管理員可見</span>`
          : `<strong style="color:${h.company_net_profit < 0 ? "var(--ad-red)" : "var(--ad-green)"};">${h.company_net_profit >= 0 ? "+" : ""}${this.fmt(h.company_net_profit)}</strong>`;
        return `
        <tr>
          <td style="white-space:nowrap;">
            <div style="font-weight:700;">${h.year} 年度</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(h.departure_date)}</div>
          </td>
          <td style="max-width:250px;">
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(h.title)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">團號：${this.esc(h.tour_code)} · ${this.esc(h.region)}</div>
          </td>
          <td style="max-width:260px;">
            <div style="font-weight:600;">${this.esc(h.wholesaler_or_land)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">飯店：${this.esc(h.hotels_used)}</div>
          </td>
          <td class="num" style="white-space:nowrap;">
            <div>${h.pax_count} 人</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">售價 ${this.fmt(h.unit_price)}</div>
          </td>
          <td class="num" style="max-width:300px;">
            <div style="font-weight:700; color:var(--ad-navy);">單人成本 ${this.fmt(h.cost_per_pax)}</div>
            <div style="font-size:0.76rem; color:var(--ad-muted); text-align:right;">${this.esc(h.daily_cost_summary)}</div>
          </td>
          <td class="num">${profitCell}</td>
          <td><button type="button" class="btn btn-sm" onclick="ADM.openTourSettlement('${this.esc(h.tour_code)}')">預決算損益單</button></td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async loadOperationsAnalytics() {
    if (!this.isAdmin()) return;
    const data = await this.api("/api/analytics/operations");
    this.state.analytics = data;

    document.getElementById("anaFormationRate").textContent = `${data.formation.formation_rate_pct}%`;
    document.getElementById("anaFormationSub").textContent =
      `已達門檻 ${data.formation.confirmed_batches} 團 ／ 招募總梯次 ${data.formation.active_batches} 團`;

    document.getElementById("anaConversionRate").textContent = `${data.conversion.conversion_rate_pct}%`;
    document.getElementById("anaConversionSub").textContent =
      `已處理轉單 ${data.conversion.converted_orders} 件 ／ 總預約私訊 ${data.conversion.total_inquiries} 件`;

    document.getElementById("anaBreakevenPct").textContent = `${data.breakeven.achievement_pct}%`;
    document.getElementById("anaBreakevenSub").textContent =
      `本月實質總毛利：${this.fmt(data.breakeven.current_month_gross_profit)}`;
    document.getElementById("anaMonthNet").textContent =
      this.fmt(data.breakeven.current_month_net_profit);

    document.getElementById("admRouteRankBody").innerHTML = (data.route_ranking || [])
      .map(
        (r, idx) => `
        <tr>
          <td style="font-weight:700; color:var(--ad-navy-dark);">#${idx + 1} ${this.esc(r.region)}</td>
          <td class="num">${r.tours_count} 團</td>
          <td class="num">${r.pax_total} 人次</td>
          <td class="num">${this.fmt(r.revenue_total)}</td>
          <td class="num" style="font-weight:700; color:${r.gross_profit_total < 0 ? "var(--ad-red)" : "var(--ad-green)"};">${this.fmt(r.gross_profit_total)}</td>
          <td class="num">${r.avg_margin_pct}%</td>
        </tr>`
      )
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async selectTour(id) {
    this.state.selectedTourId = id;
    this.renderGroupTours();
    await this.loadTourOrders(id);
  },

  async loadTourOrders(tourId) {
    const data = await this.api(`/api/group-tours/${tourId}/orders`);
    const t = data.tour;
    this.state.tourOrders = data.orders || [];
    document.getElementById("admSelectedTourHeading").textContent =
      `【${t.tour_code}】${t.tour_name} — 團員名單與繳費明細表`;
    document.getElementById("admSelectedTourSub").textContent =
      `屬性：${t.operation_mode || "自組團體"} ｜ 出發：${t.departure_date} ｜ 領隊：${t.guide_name} ｜ 接駁：${t.pickup_note}`;

    const payOpts = ["待收訂金", "訂金已收", "尾款已結清", "開票完成"];
    const tbody = document.getElementById("admGroupOrdersBody");

    if (!this.state.tourOrders.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:1.2rem; color:var(--ad-muted);">尚無報名紀錄，請點選右上角「新增報名與繳費紀錄」。</td></tr>`;
      return;
    }

    tbody.innerHTML = this.state.tourOrders
      .map((o) => {
        const unpaid = Math.max(0, Number(o.total_amount || 0) - Number(o.deposit_paid || 0));
        return `
        <tr>
          <td style="font-weight:700;">${this.esc(o.order_no)}</td>
          <td>
            <div style="font-weight:700;">${this.esc(o.contact_name)}</div>
            <div style="font-size:0.8rem; color:var(--ad-muted);">${this.esc(o.contact_phone)}</div>
          </td>
          <td style="max-width:210px;">
            <div style="font-weight:700;">共 ${o.pax_count} 人</div>
            <div style="font-size:0.82rem; color:var(--ad-muted);">${this.esc(o.pax_names)}</div>
          </td>
          <td style="max-width:190px;">
            <div>${this.esc(o.room_type)}</div>
            <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(o.dietary_mobility)}</div>
          </td>
          <td class="num">
            <div>應繳 ${this.fmt(o.total_amount)}</div>
            <div style="font-size:0.8rem; color:${unpaid === 0 ? "var(--ad-green)" : "var(--ad-amber)"};">已收 ${this.fmt(o.deposit_paid)}</div>
          </td>
          <td>
            <div style="font-size:0.82rem;">訂金：<strong>${this.esc(o.deposit_status || (o.deposit_paid > 0 ? "已收" : "未收"))}</strong></div>
            <div style="font-size:0.82rem;">尾款：<strong>${this.esc(o.balance_status || (unpaid === 0 ? "已收" : "未收"))}</strong></div>
          </td>
          <td style="max-width:210px;">
            <div style="font-weight:600;">${this.esc(o.payment_method || "匯款轉帳")}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">收據：${this.esc(o.receipt_no || "待開立")}</div>
            ${o.payment_link ? `<div style="font-size:0.75rem; color:var(--ad-navy); word-break:break-all;">${this.esc(o.payment_link)}</div>` : ""}
          </td>
          <td>
            <div style="display:flex; gap:0.35rem; flex-wrap:wrap; align-items:center;">
              ${this.renderOrderContractAction(o)}
              <button type="button" class="btn btn-sm btn-terra" onclick="ADM.openPayLinkModal(${o.id})">收款連結／分流</button>
              <select class="ctrl" style="padding:0.24rem 0.45rem; font-size:0.82rem;" onchange="ADM.updateGroupOrderStatus(${o.id}, this.value)">
                ${payOpts.map((st) => `<option value="${st}" ${o.payment_status === st ? "selected" : ""}>${st}</option>`).join("")}
              </select>
              <button type="button" class="btn btn-sm" onclick="ADM.openGroupOrderModal(${o.id})">編輯</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  openPayLinkModal(orderId) {
    const ord = this.state.tourOrders.find((x) => x.id === orderId);
    const tour = this.state.tours.find((x) => x.id === this.state.selectedTourId);
    if (!ord || !tour) return;

    document.getElementById("plOrderId").value = ord.id;
    const unpaid = Math.max(0, Number(ord.total_amount || 0) - Number(ord.deposit_paid || 0));
    document.getElementById("plAmount").value = unpaid > 0 ? unpaid : ord.total_amount;
    document.getElementById("plReceiptNo").value = ord.receipt_no || "";
    document.getElementById("plGeneratedResult").style.display = "none";

    const isCoTour = (tour.operation_mode || "").includes("併團");
    const marginPct =
      tour.unit_price > 0
        ? ((tour.unit_price - tour.est_cost_per_pax + tour.est_rebate_per_pax) / tour.unit_price) * 100
        : 15;

    const alertBox = document.getElementById("plGuardrailAlert");
    if (isCoTour || marginPct < 10) {
      alertBox.innerHTML = `
        <div class="guardrail-box">
          <strong>毛利保護提醒（同業併團／薄利訂單防呆）：</strong><br />
          本梯次屬於「${this.esc(tour.operation_mode)}」，平均退佣毛利約 ${marginPct.toFixed(1)}%。若使用富元自有刷卡機，2.0% 手續費將侵蝕退佣利潤，系統預設切換為<strong>「轉由上游大盤代刷卡」</strong>。
        </div>`;
      document.getElementById("plGateway").value = "WHOLESALER_CARD";
    } else {
      alertBox.innerHTML = `
        <div style="padding:0.7rem 0.9rem; background:#EDF6F3; border:1px solid #A7D7C9; border-radius:4px; font-size:0.86rem; color:#164E3E; margin-bottom:0.85rem;">
          本梯次為富元自組團體（預估毛利率 ${marginPct.toFixed(1)}%），優先建議銀行匯款或門市收現零手續費。
        </div>`;
      document.getElementById("plGateway").value = "BANK_TRANSFER";
    }
    this.updatePayLinkFeePreview();
    this.openModal("payLinkModal");
  },

  updatePayLinkFeePreview() {
    const gw = document.getElementById("plGateway").value;
    const wsWrap = document.getElementById("plWholesalerWrap");
    if (wsWrap) wsWrap.style.display = gw === "WHOLESALER_CARD" ? "flex" : "none";
    const amt = Number(document.getElementById("plAmount").value || 0);
    const fee = gw === "OWN_CARD" ? Math.round(amt * 0.02) : 0;
    document.getElementById("plFeeSummary").textContent =
      `本次收款金額 ${this.fmt(amt)} ｜ 預估富元負擔 2% 刷卡手續費：${this.fmt(fee)} ｜ 實入淨額：${this.fmt(amt - fee)}`;
  },

  async generatePayLink(e) {
    e.preventDefault();
    const oid = document.getElementById("plOrderId").value;
    const wsEl = document.getElementById("plWholesalerName");
    const res = await this.api(`/api/group-orders/${oid}/payment-link`, {
      method: "POST",
      body: JSON.stringify({
        gateway: document.getElementById("plGateway").value,
        wholesaler_name: wsEl ? wsEl.value : "可樂旅遊",
        charge_amount: Number(document.getElementById("plAmount").value || 0),
        receipt_no: document.getElementById("plReceiptNo").value.trim(),
      }),
    });
    const box = document.getElementById("plGeneratedResult");
    box.style.display = "block";
    box.innerHTML = `
      <div style="font-weight:700; color:var(--ad-navy-dark); margin-bottom:0.25rem;">已配發代收轉付收據號：${this.esc(res.receipt_no)}</div>
      <div style="font-size:0.86rem; word-break:break-all;">收款說明：<strong>${this.esc(res.payment_link)}</strong></div>
    `;
    this.notify("已產生收款連結與代收轉付收據編號。");
    await this.loadTourOrders(this.state.selectedTourId);
  },

  openGroupTourModal(id = null) {
    document.getElementById("gtId").value = id || "";
    if (id) {
      const t = this.state.tours.find((x) => x.id === id);
      if (!t) return;
      document.getElementById("admGtModalTitle").textContent = `編輯梯次：${t.tour_code}`;
      document.getElementById("gtCode").value = t.tour_code;
      document.getElementById("gtOpMode").value = t.operation_mode || "自組團體";
      document.getElementById("gtName").value = t.tour_name;
      document.getElementById("gtRegion").value = t.region;
      document.getElementById("gtGuide").value = t.guide_name;
      document.getElementById("gtDep").value = t.departure_date;
      document.getElementById("gtRet").value = t.return_date;
      document.getElementById("gtMin").value = t.min_pax;
      document.getElementById("gtMax").value = t.max_pax;
      document.getElementById("gtPrice").value = t.unit_price;
      document.getElementById("gtCost").value = t.est_cost_per_pax;
      document.getElementById("gtRebate").value = t.est_rebate_per_pax;
      document.getElementById("gtPickup").checked = Boolean(t.luodong_pickup);
      document.getElementById("gtPickupNote").value = t.pickup_note;
      document.getElementById("gtTicketDl").value = t.ticket_deadline || "";
      document.getElementById("gtTicketDone").checked = Boolean(t.ticket_done);
      document.getElementById("gtHotelDl").value = t.hotel_cancel_deadline || "";
      document.getElementById("gtHotelDone").checked = Boolean(t.hotel_done);
      document.getElementById("gtNoticeDl").value = t.confirm_notice_deadline || "";
      document.getElementById("gtNoticeDone").checked = Boolean(t.confirm_notice_done);
    } else {
      document.getElementById("admGtForm").reset();
      document.getElementById("gtId").value = "";
      document.getElementById("admGtModalTitle").textContent = "新增開團招攬梯次";
      const d1 = new Date();
      d1.setDate(d1.getDate() + 40);
      const d2 = new Date(d1);
      d2.setDate(d2.getDate() + 4);
      document.getElementById("gtDep").value = d1.toISOString().slice(0, 10);
      document.getElementById("gtRet").value = d2.toISOString().slice(0, 10);
      const dt1 = new Date(d1); dt1.setDate(dt1.getDate() - 14);
      const dt2 = new Date(d1); dt2.setDate(dt2.getDate() - 10);
      const dt3 = new Date(d1); dt3.setDate(dt3.getDate() - 7);
      document.getElementById("gtTicketDl").value = dt1.toISOString().slice(0, 10);
      document.getElementById("gtHotelDl").value = dt2.toISOString().slice(0, 10);
      document.getElementById("gtNoticeDl").value = dt3.toISOString().slice(0, 10);
    }
    this.openModal("groupTourModal");
  },

  async saveGroupTour(e) {
    e.preventDefault();
    const id = document.getElementById("gtId").value;
    const payload = {
      tour_code: document.getElementById("gtCode").value.trim(),
      operation_mode: document.getElementById("gtOpMode").value,
      tour_name: document.getElementById("gtName").value.trim(),
      region: document.getElementById("gtRegion").value.trim(),
      guide_name: document.getElementById("gtGuide").value.trim(),
      departure_date: document.getElementById("gtDep").value,
      return_date: document.getElementById("gtRet").value,
      min_pax: Number(document.getElementById("gtMin").value || 16),
      max_pax: Number(document.getElementById("gtMax").value || 24),
      unit_price: Number(document.getElementById("gtPrice").value || 43800),
      est_cost_per_pax: Number(document.getElementById("gtCost").value || 34800),
      est_rebate_per_pax: Number(document.getElementById("gtRebate").value || 2400),
      luodong_pickup: document.getElementById("gtPickup").checked,
      pickup_note: document.getElementById("gtPickupNote").value.trim(),
      ticket_deadline: document.getElementById("gtTicketDl").value,
      ticket_done: document.getElementById("gtTicketDone").checked,
      hotel_cancel_deadline: document.getElementById("gtHotelDl").value,
      hotel_done: document.getElementById("gtHotelDone").checked,
      confirm_notice_deadline: document.getElementById("gtNoticeDl").value,
      confirm_notice_done: document.getElementById("gtNoticeDone").checked,
    };
    if (id) {
      await this.api(`/api/group-tours/${id}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      const res = await this.api("/api/group-tours", { method: "POST", body: JSON.stringify(payload) });
      this.state.selectedTourId = res.item?.id || this.state.selectedTourId;
    }
    this.closeModal("groupTourModal");
    this.notify("開團招攬梯次已儲存。");
    await Promise.all([this.loadGroupTours(), this.loadOverview()]);
  },

  openGroupOrderModal(oid = null) {
    if (!this.state.selectedTourId) return;
    const tour = this.state.tours.find((t) => t.id === this.state.selectedTourId);
    document.getElementById("goId").value = oid || "";
    if (oid) {
      const o = this.state.tourOrders.find((x) => x.id === oid);
      if (!o) return;
      document.getElementById("admGoModalTitle").textContent = `編輯報名與繳費紀錄：${o.order_no}`;
      document.getElementById("goName").value = o.contact_name;
      document.getElementById("goPhone").value = o.contact_phone;
      document.getElementById("goPax").value = o.pax_count;
      document.getElementById("goStatus").value = o.payment_status;
      document.getElementById("goPaxNames").value = o.pax_names;
      document.getElementById("goPassport").value = o.passport_info;
      document.getElementById("goRoom").value = o.room_type;
      document.getElementById("goDiet").value = o.dietary_mobility;
      document.getElementById("goSpot").value = o.pickup_spot;
      document.getElementById("goTotal").value = o.total_amount;
      document.getElementById("goPaid").value = o.deposit_paid;
      document.getElementById("goMethod").value = o.payment_method || "銀行匯款轉帳";
      document.getElementById("goReceipt").value = o.receipt_no || "";
    } else {
      document.getElementById("admGoForm").reset();
      document.getElementById("goId").value = "";
      document.getElementById("admGoModalTitle").textContent = "新增團員報名與繳費紀錄";
      document.getElementById("goPax").value = 2;
      document.getElementById("goTotal").value = (tour?.unit_price || 43800) * 2;
      document.getElementById("goPaid").value = 20000;
    }
    this.openModal("groupOrderModal");
  },

  recalcGoTotal() {
    const tour = this.state.tours.find((t) => t.id === this.state.selectedTourId);
    const pax = Number(document.getElementById("goPax").value || 1);
    if (tour) document.getElementById("goTotal").value = tour.unit_price * pax;
  },

  async saveGroupOrder(e) {
    e.preventDefault();
    const oid = document.getElementById("goId").value;
    const total = Number(document.getElementById("goTotal").value || 0);
    const paid = Number(document.getElementById("goPaid").value || 0);
    const payload = {
      contact_name: document.getElementById("goName").value.trim(),
      contact_phone: document.getElementById("goPhone").value.trim(),
      pax_count: Number(document.getElementById("goPax").value || 1),
      payment_status: document.getElementById("goStatus").value,
      pax_names: document.getElementById("goPaxNames").value.trim(),
      passport_info: document.getElementById("goPassport").value.trim(),
      room_type: document.getElementById("goRoom").value.trim(),
      dietary_mobility: document.getElementById("goDiet").value.trim(),
      pickup_spot: document.getElementById("goSpot").value.trim(),
      total_amount: total,
      deposit_paid: paid,
      deposit_status: paid > 0 ? "已收" : "未收",
      balance_status: paid >= total ? "已收" : "未收",
      payment_method: document.getElementById("goMethod").value,
      receipt_no: document.getElementById("goReceipt").value.trim(),
    };
    if (oid) {
      await this.api(`/api/group-orders/${oid}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await this.api(`/api/group-tours/${this.state.selectedTourId}/orders`, { method: "POST", body: JSON.stringify(payload) });
    }
    this.closeModal("groupOrderModal");
    this.notify("團員報名與繳費紀錄已更新。");
    await Promise.all([this.loadGroupTours(), this.loadOverview()]);
  },

  async updateGroupOrderStatus(oid, payment_status) {
    await this.api(`/api/group-orders/${oid}`, { method: "PUT", body: JSON.stringify({ payment_status }) });
    this.notify(`訂單狀態已更新為：${payment_status}`);
    await Promise.all([this.loadGroupTours(), this.loadOverview()]);
  },

  exportTourCsv() {
    if (!this.state.selectedTourId) return;
    window.location.href = `/api/group-tours/${this.state.selectedTourId}/export-csv`;
  },

  // =========================================================================
  // 3. 官網免預付預約單與社群收件匣
  // =========================================================================
  async loadRetailOrders() {
    const source = document.getElementById("admRtlSourceFilter").value;
    const order_type = document.getElementById("admRtlTypeFilter").value;
    const params = new URLSearchParams({ source, order_type });
    const data = await this.api(`/api/retail-orders?${params.toString()}`);
    this.state.retailOrders = data.items || [];
    this.renderRetailOrders();
  },

  renderRetailOrders() {
    const statuses = ["待聯繫確認", "收件辦理中", "領務局送件中", "已開票／通知取件", "已結案入帳"];
    const tbody = document.getElementById("admRetailBody");
    tbody.innerHTML = this.state.retailOrders
      .map(
        (r) => `
        <tr>
          <td>
            <div style="font-weight:700;">${this.esc(r.order_no)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(r.created_at)}</div>
          </td>
          <td>${this.esc(r.source_platform)}</td>
          <td>${this.esc(r.order_type)}</td>
          <td>
            <div style="font-weight:700;">${this.esc(r.customer_name)}</div>
            <div style="font-size:0.8rem; color:var(--ad-muted);">${this.esc(r.phone)}</div>
          </td>
          <td style="max-width:280px;">
            <div>${this.esc(r.item_title)}</div>
            ${r.notes ? `<div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(r.notes)}</div>` : ""}
          </td>
          <td class="num">${this.fmt(r.total_price)}</td>
          <td class="num">${this.fmt(r.supplier_cost)}</td>
          <td class="num" style="color:var(--ad-green);">${this.fmt(r.net_profit)}</td>
          <td>
            <div style="display:flex; gap:0.35rem; flex-wrap:wrap; align-items:center;">
              <select class="ctrl" style="padding:0.24rem 0.5rem; font-size:0.82rem;" onchange="ADM.updateRetailStatus(${r.id}, this.value)">
                ${statuses.map((s) => `<option value="${s}" ${r.status === s ? "selected" : ""}>${s}</option>`).join("")}
              </select>
              <button type="button" class="btn btn-sm btn-terra" onclick="ADM.openQuickLiteGuideFromOrder(${r.id})">贈航點乾貨 PDF</button>
            </div>
          </td>
        </tr>`
      )
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async updateRetailStatus(id, status) {
    await this.api(`/api/retail-orders/${id}`, { method: "PUT", body: JSON.stringify({ status }) });
    this.notify(`預約代辦單狀態已更新為：${status}`);
    await Promise.all([this.loadRetailOrders(), this.loadOverview()]);
    this.renderOverviewLists();
  },

  openRetailModal() {
    document.getElementById("admRtlForm").reset();
    this.syncRtlPreset();
    this.openModal("retailModal");
  },

  syncRtlPreset() {
    const t = document.getElementById("rtlType").value;
    const q = Math.max(1, Number(document.getElementById("rtlQty").value || 1));
    if (t.includes("護照")) {
      document.getElementById("rtlTitle").value = `成人晶片護照換發代辦 x ${q} 本`;
      document.getElementById("rtlTotal").value = 1700 * q;
      document.getElementById("rtlCost").value = 1340 * q;
    } else {
      document.getElementById("rtlTitle").value = `傳統航空同業優惠機票代訂 x ${q} 張`;
      document.getElementById("rtlTotal").value = 18000 * q;
      document.getElementById("rtlCost").value = 16800 * q;
    }
  },

  async saveRetailOrder(e) {
    e.preventDefault();
    await this.api("/api/retail-orders", {
      method: "POST",
      body: JSON.stringify({
        order_type: document.getElementById("rtlType").value,
        quantity: Number(document.getElementById("rtlQty").value || 1),
        customer_name: document.getElementById("rtlName").value.trim(),
        phone: document.getElementById("rtlPhone").value.trim(),
        item_title: document.getElementById("rtlTitle").value.trim(),
        total_price: Number(document.getElementById("rtlTotal").value || 0),
        supplier_cost: Number(document.getElementById("rtlCost").value || 0),
      }),
    });
    this.closeModal("retailModal");
    this.notify("門市代辦訂單已建立。");
    await Promise.all([this.loadRetailOrders(), this.loadOverview()]);
  },

  async loadMessages() {
    const plat = document.getElementById("admMsgPlatFilter").value;
    const data = await this.api(`/api/messages?platform=${encodeURIComponent(plat)}`);
    this.state.messages = data.items || [];
    if (!this.state.activeMsgId && this.state.messages.length) {
      this.state.activeMsgId = this.state.messages[0].id;
    }
    this.renderMessages();
    this.renderActiveChat();
    this.renderConvFields();
  },

  renderMessages() {
    document.getElementById("admMsgList").innerHTML = this.state.messages
      .map(
        (m) => `
        <div class="msg-item ${m.id === this.state.activeMsgId ? "active" : ""}" onclick="ADM.selectMsg(${m.id})">
          <div style="display:flex; justify-content:space-between; font-size:0.78rem; color:var(--ad-muted);">
            <strong>${this.esc(m.platform)}</strong>
            <span>${m.unread ? "未讀" : this.esc(m.status)}</span>
          </div>
          <div style="font-weight:700; margin:0.15rem 0;">${this.esc(m.sender_name)}</div>
          <div style="font-size:0.8rem; color:var(--ad-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${this.esc(m.last_message)}</div>
        </div>`
      )
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  selectMsg(id) {
    this.state.activeMsgId = id;
    this.renderMessages();
    this.renderActiveChat();
  },

  renderActiveChat() {
    const m = this.state.messages.find((x) => x.id === this.state.activeMsgId);
    if (!m) return;
    document.getElementById("admChatHead").textContent = `${m.sender_name}（${m.phone || "待留電話"}）`;
    document.getElementById("admChatHistory").innerHTML = (m.messages || [])
      .map(
        (b) => `
        <div class="bubble ${b.role === "staff" ? "staff" : "cust"}">
          <div style="font-size:0.74rem; opacity:0.75; margin-bottom:0.15rem;">${this.esc(b.sender)} · ${this.esc(b.time)}</div>
          <div>${this.esc(b.text)}</div>
        </div>`
      )
      .join("");
    document.getElementById("admConvName").value = m.sender_name.replace(/（.*）/, "");
    document.getElementById("admConvPhone").value = m.phone || "0912-000-000";
  },

  fillQuickReply(k) {
    document.getElementById("admReplyInput").value = ADM_QUICK_REPLIES[k] || "";
  },

  async sendReply(e) {
    e.preventDefault();
    if (!this.state.activeMsgId) return;
    const inp = document.getElementById("admReplyInput");
    await this.api(`/api/messages/${this.state.activeMsgId}/reply`, {
      method: "POST",
      body: JSON.stringify({ text: inp.value.trim() }),
    });
    inp.value = "";
    this.notify("回覆已儲存至對話紀錄。");
    await Promise.all([this.loadMessages(), this.loadOverview()]);
  },

  renderConvFields() {
    const t = document.getElementById("admConvType").value;
    const box = document.getElementById("admConvExtra");
    if (t === "passport") {
      box.innerHTML = `<div class="f-field"><label>辦理本數（成人每本 1,700 元，含服務費 400 元）</label><input type="number" id="cQty" class="ctrl" value="2" min="1" /></div>`;
    } else if (t === "ticket_fit") {
      box.innerHTML = `
        <div class="f-field"><label>實收總額</label><input type="number" id="cTotal" class="ctrl" value="36000" /></div>
        <div class="f-field" style="margin-top:0.45rem;"><label>同業淨成本</label><input type="number" id="cCost" class="ctrl" value="33600" /></div>`;
    } else {
      const opts = (this.state.tours || [])
        .map((tr) => `<option value="${tr.id}">${this.esc(tr.tour_code)}｜${this.esc(tr.tour_name)}</option>`)
        .join("");
      box.innerHTML = `
        <div class="f-field"><label>報名梯次</label><select id="cTourId" class="ctrl">${opts}</select></div>
        <div class="f-field" style="margin-top:0.45rem;"><label>報名人數</label><input type="number" id="cPax" class="ctrl" value="2" min="1" /></div>`;
    }
  },

  async submitConvertOrder(e) {
    e.preventDefault();
    if (!this.state.activeMsgId) return;
    const t = document.getElementById("admConvType").value;
    const payload = {
      convert_type: t,
      customer_name: document.getElementById("admConvName").value.trim(),
      phone: document.getElementById("admConvPhone").value.trim(),
      sync_accounting: true,
    };
    if (t === "passport") payload.quantity = Number(document.getElementById("cQty").value || 1);
    else if (t === "ticket_fit") {
      payload.total_price = Number(document.getElementById("cTotal").value || 0);
      payload.supplier_cost = Number(document.getElementById("cCost").value || 0);
    } else {
      payload.tour_id = Number(document.getElementById("cTourId").value);
      payload.pax_count = Number(document.getElementById("cPax").value || 2);
    }
    const res = await this.api(`/api/messages/${this.state.activeMsgId}/convert-order`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    this.notify(res.summary);
    await this.refreshAll();
  },

  // =========================================================================
  // 4. 社群議題與成效管理看板 (Module 1) ＆ 品牌圖卡 Canvas PNG 匯出 (Module 2)
  // =========================================================================
  defaultFiveSlides(title = "", axis = "日本秘境與微包團招牌") {
    const clean = String(title || "富元旅行社實用旅遊整理").replace(/^[\[【].*?[\]】]\s*/, "");
    if (axis === "宜蘭出國實用剛需") {
      return [
        { heading: clean.slice(0, 26) || "宜蘭鄉親出國實用準備清單", body: "出發前先確認護照效期滿六個月與交通接駁安排，省時安心不慌張。" },
        { heading: "重點一：護照效期須滿六個月以上", body: "多數國際航線要求出發當日護照效期滿 6 個月，訂票前先翻開資料頁檢查最穩妥。" },
        { heading: "重點二：羅東高中正對面免跑台北排隊", body: "成人晶片護照每本 NT$ 1,700（政府規費 1,300＋專人審件代辦費 400；購票參團再折 100），接送孩子順路五分鐘即可交件。" },
        { heading: "重點三：傳統航空機票與包車一站代訂", body: "可委託甲種旅行社查詢華航、長榮、星宇同業票價，並代訂日本合法綠牌包車。" },
        { heading: "透明價格公開・歡迎至官網或門市洽詢", body: "辦妥取件加贈厚款透明護照保護套，歡迎至富元官網看透明價格或加官方 LINE 專人服務。" },
      ];
    }
    return [
      { heading: clean.slice(0, 26) || "宜蘭家庭日本溫泉慢旅提案", body: "專為宜蘭長輩與孝親家庭設計，從羅東上專車那一刻起就不必扛大行李轉乘。" },
      { heading: "羅東公正路門市往返桃園機場專車接送", body: "滿 6 人即可派專車於羅東高中正對面富元一樓門市或市區定點接送直達航廈。" },
      { heading: "優先安排近電梯「洋室雙床房」", body: "體貼膝蓋不便的長輩，全程優先指定近電梯西式雙床房型，減少走廊步行負擔。" },
      { heading: "不吃牛、早齋與清淡飲食逐一落實", body: "出發前建立團員飲食照護卡，由本社長年帶日本線的資深導遊隨團照料，全程不進購物站。" },
      { heading: "每日行程與 A/B 方案透明報價公開", body: "全站採免預付線上預約卡位，確認機位保留無誤後再行收訂，安心零負擔。" },
    ];
  },

  populateGenTargets() {
    const srcEl = document.getElementById("admGenSrcType");
    const sel = document.getElementById("admGenTarget");
    if (!srcEl || !sel) return;
    const st = srcEl.value;
    if (st === "group_tour") {
      sel.disabled = false;
      sel.innerHTML = (this.state.tours || [])
        .map((t) => `<option value="${t.id}" ${t.remaining_to_min > 0 ? "selected" : ""}>${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`)
        .join("");
    } else if (st === "itinerary") {
      sel.disabled = false;
      sel.innerHTML = (this.state.itineraries || [])
        .filter((x) => x.stage === "featured")
        .map((it) => `<option value="${it.id}">${this.esc(it.code)}｜${this.esc(it.title)}</option>`)
        .join("");
    } else {
      sel.disabled = true;
      sel.innerHTML = `<option value="">羅東高中正對面門市護照簽證與自由行機票服務</option>`;
    }
  },

  populateSpStatusOptions(selectedVal = "草稿待家人審核") {
    const sel = document.getElementById("admSpApprStatus");
    if (!sel) return;
    const familyOpts = ["點子收集中", "草稿待家人審核", "家人已核准待發", "已發佈", "暫緩不發"];
    const staffOpts = ["點子收集中", "草稿待家人審核"];
    const opts = this.isFamilyApprover() ? familyOpts : staffOpts;
    const finalList = opts.includes(selectedVal) ? opts : [...opts, selectedVal];
    sel.innerHTML = finalList
      .map((st) => `<option value="${this.esc(st)}" ${st === selectedVal ? "selected" : ""}>${this.esc(st)}</option>`)
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  resetSpForm() {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    const idEl = document.getElementById("admSpId");
    if (!idEl) return;
    idEl.value = "";
    document.getElementById("admSpAxis").value = "日本秘境與微包團招牌";
    document.getElementById("admSpProposer").value = this.state.user?.display_name || "林專員（OP）";
    document.getElementById("admSpDate").value = `${d.toISOString().slice(0, 10)} 19:00`;
    document.getElementById("admSpPlat").value = "IG + FB + LINE";
    document.getElementById("admSpRef").value = "";
    this.populateSpStatusOptions("草稿待家人審核");
    document.getElementById("admSpTitle").value = "";
    document.getElementById("admSpIdeaNotes").value = "";
    document.getElementById("admSpIg").value = "";
    document.getElementById("admSpFb").value = "";
    document.getElementById("admSpLine").value = "";
    document.getElementById("admSpVisual").value = "";
    this.state.modalSlidesDraft = this.defaultFiveSlides("", "日本秘境與微包團招牌");
    this.state.modalSlideIdx = 0;
    this.renderModalSlidesEditor();
  },

  renderModalSlidesEditor() {
    const wrap = document.getElementById("modalSlidesInputsWrap");
    if (!wrap) return;
    if (!Array.isArray(this.state.modalSlidesDraft) || this.state.modalSlidesDraft.length < 5) {
      this.state.modalSlidesDraft = this.defaultFiveSlides(
        document.getElementById("admSpTitle")?.value || "",
        document.getElementById("admSpAxis")?.value || "日本秘境與微包團招牌"
      );
    }
    const idx = this.state.modalSlideIdx || 0;
    const cur = this.state.modalSlidesDraft[idx] || { heading: "", body: "" };

    document.querySelectorAll("#modalSlideTabs .slide-tab-btn").forEach((b, i) => {
      b.classList.toggle("active", i === idx);
    });

    wrap.innerHTML = `
      <div style="background:#FAF8F4; border:1px solid var(--ad-line); border-radius:4px; padding:0.75rem;">
        <div class="f-field" style="margin-bottom:0.45rem;">
          <label>第 ${idx + 1} 頁 (${String(idx + 1).padStart(2, "0")}/05) 標題</label>
          <input type="text" class="ctrl" value="${this.esc(cur.heading)}" oninput="ADM.onModalSlideInput('heading', this.value)" />
        </div>
        <div class="f-field">
          <label>第 ${idx + 1} 頁重點說明內文</label>
          <textarea class="ctrl" rows="2" oninput="ADM.onModalSlideInput('body', this.value)">${this.esc(cur.body)}</textarea>
        </div>
      </div>
    `;
    this.refreshModalBrandCard();
  },

  setModalSlideIdx(idx) {
    this.state.modalSlideIdx = idx;
    this.renderModalSlidesEditor();
  },

  onModalSlideInput(field, val) {
    const idx = this.state.modalSlideIdx || 0;
    if (!this.state.modalSlidesDraft[idx]) {
      this.state.modalSlidesDraft[idx] = { heading: "", body: "" };
    }
    this.state.modalSlidesDraft[idx][field] = val;
    this.refreshModalBrandCard();
  },

  setModalCardMode(mode) {
    this.state.modalCardMode = mode;
    const b1 = document.getElementById("btnModalModeCarousel");
    const b2 = document.getElementById("btnModalModeLine");
    const bAll = document.getElementById("btnModalDownloadAll5");
    if (b1) b1.classList.toggle("btn-navy", mode === "carousel");
    if (b2) b2.classList.toggle("btn-navy", mode === "line_senior");
    if (bAll) bAll.style.display = mode === "carousel" ? "inline-flex" : "none";
    this.refreshModalBrandCard();
  },

  buildDraftPostFromModal() {
    return {
      id: Number(document.getElementById("admSpId")?.value || 0) || 1,
      title: document.getElementById("admSpTitle")?.value.trim() || "富元旅行社實用旅遊與證件指南",
      topic_axis: document.getElementById("admSpAxis")?.value || "日本秘境與微包團招牌",
      slot_day: document.getElementById("admGenSlot")?.value || "週一固定欄目",
      line_copy: document.getElementById("admSpLine")?.value || "",
      carousel_slides: this.state.modalSlidesDraft,
    };
  },

  refreshModalBrandCard() {
    const canvas = document.getElementById("modalBrandCardCanvas");
    if (!canvas) return;
    const draftObj = this.buildDraftPostFromModal();
    this.drawBrandCardToCanvas(
      canvas,
      draftObj,
      this.state.modalCardMode,
      this.state.modalSlideIdx
    );
  },

  openSocialTopicModal(id = null) {
    this.populateGenTargets();
    if (id) {
      const p = this.state.socialPosts.find((x) => x.id === id);
      if (!p) return;
      document.getElementById("spModalTitle").textContent = `編輯社群議題與 5 頁品牌圖卡：#${p.id}`;
      document.getElementById("admSpId").value = p.id;
      document.getElementById("admGenSlot").value = p.slot_day || "週一固定欄目";
      document.getElementById("admSpAxis").value = p.topic_axis || "日本秘境與微包團招牌";
      document.getElementById("admSpProposer").value = p.proposer || p.author || "";
      document.getElementById("admSpDate").value = p.scheduled_date || "";
      document.getElementById("admSpPlat").value = p.platform || "IG + FB + LINE";
      document.getElementById("admSpRef").value = p.linked_ref || "";
      this.populateSpStatusOptions(p.approval_status || "草稿待家人審核");
      document.getElementById("admSpTitle").value = p.title || "";
      document.getElementById("admSpIdeaNotes").value = p.idea_notes || "";
      document.getElementById("admSpIg").value = p.ig_copy || "";
      document.getElementById("admSpFb").value = p.fb_copy || "";
      document.getElementById("admSpLine").value = p.line_copy || "";
      document.getElementById("admSpVisual").value = p.visual_prompt || "";
      this.state.modalSlidesDraft = JSON.parse(
        JSON.stringify(p.carousel_slides || this.defaultFiveSlides(p.title, p.topic_axis))
      );
      this.state.modalSlideIdx = 0;
      this.renderModalSlidesEditor();
    } else {
      document.getElementById("spModalTitle").textContent = "新增社群議題與 5 頁品牌圖卡";
      this.resetSpForm();
    }
    this.openModal("socialTopicModal");
    setTimeout(() => this.refreshModalBrandCard(), 30);
  },

  async generateCleanCopy() {
    const res = await this.api("/api/social-posts/generate-template", {
      method: "POST",
      body: JSON.stringify({
        source_type: document.getElementById("admGenSrcType").value,
        source_id: document.getElementById("admGenTarget").value || null,
        slot_day: document.getElementById("admGenSlot").value,
        platform: document.getElementById("admSpPlat").value,
        style_tone: "溫暖平實",
        custom_highlight: document.getElementById("admGenHighlight").value.trim(),
      }),
    });
    const g = res.draft;
    this.state.lastGenRef = g.linked_ref;
    this.state.lastGenTheme = g.column_theme;
    document.getElementById("admSpAxis").value = g.topic_axis || "日本秘境與微包團招牌";
    document.getElementById("admSpRef").value = g.linked_ref || "";
    document.getElementById("admSpTitle").value = g.title;
    document.getElementById("admSpIdeaNotes").value = g.idea_notes || "";
    document.getElementById("admSpIg").value = g.ig_copy;
    document.getElementById("admSpFb").value = g.fb_copy;
    document.getElementById("admSpLine").value = g.line_copy;
    document.getElementById("admSpVisual").value = g.visual_prompt;
    if (Array.isArray(g.carousel_slides) && g.carousel_slides.length === 5) {
      this.state.modalSlidesDraft = g.carousel_slides;
    }
    this.renderModalSlidesEditor();
    this.notify("已產生三平台平實文案與五頁品牌圖卡文字。");
  },

  quickFilterSocial(mode) {
    document.getElementById("admSpFilterAxis").value = "ALL";
    document.getElementById("admSpFilterAppr").value = "ALL";
    document.getElementById("admSpFilterMode").value = mode;
    this.loadSocialPosts();
  },

  toggleTopicSuggestDrawer() {
    const el = document.getElementById("spSuggestDrawer");
    if (!el) return;
    const willOpen = el.style.display === "none";
    el.style.display = willOpen ? "block" : "none";
    if (willOpen && !this.state.suggestedTopics.length) {
      this.loadSuggestedTopics("ALL");
    }
  },

  async loadSuggestedTopics(axis = "ALL") {
    const data = await this.api("/api/social-posts/suggest-topics", {
      method: "POST",
      body: JSON.stringify({ topic_axis: axis }),
    });
    this.state.suggestedTopics = data.topics || [];
    const grid = document.getElementById("spSuggestGrid");
    if (!grid) return;
    grid.innerHTML = this.state.suggestedTopics
      .map((t, idx) => {
        const isUtil = t.topic_axis === "宜蘭出國實用剛需";
        return `
        <div class="topic-suggest-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;">
            <span class="axis-badge ${isUtil ? "axis-utility" : "axis-japan"}">${this.esc(t.topic_axis)}</span>
            <span style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(t.slot_day)} · ${this.esc(t.platform)}</span>
          </div>
          <div style="font-weight:700; color:var(--ad-navy-dark); font-size:0.95rem;">${this.esc(t.title)}</div>
          <div style="font-size:0.82rem; color:var(--ad-muted);">${this.esc(t.idea_notes)}</div>
          <div style="display:flex; gap:0.45rem; margin-top:auto; padding-top:0.35rem;">
            <button type="button" class="btn btn-sm btn-navy" onclick="ADM.adoptSuggestedTopic(${idx}, false)">一鍵加入議題看板</button>
            <button type="button" class="btn btn-sm" onclick="ADM.adoptSuggestedTopic(${idx}, true)">載入編輯器預覽圖卡</button>
          </div>
        </div>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async adoptSuggestedTopic(idx, openInModal = false) {
    const t = this.state.suggestedTopics[idx];
    if (!t) return;
    const d = new Date();
    d.setDate(d.getDate() + 3);
    const sched = `${d.toISOString().slice(0, 10)} 18:30`;

    if (openInModal) {
      this.openSocialTopicModal(null);
      document.getElementById("admSpAxis").value = t.topic_axis;
      document.getElementById("admSpProposer").value = t.proposer || "系統雙軸建議";
      document.getElementById("admSpDate").value = sched;
      document.getElementById("admSpPlat").value = t.platform;
      document.getElementById("admSpRef").value = t.linked_ref || "";
      document.getElementById("admSpTitle").value = t.title;
      document.getElementById("admSpIdeaNotes").value = t.idea_notes || "";
      document.getElementById("admSpIg").value = t.ig_copy || "";
      document.getElementById("admSpFb").value = t.fb_copy || "";
      document.getElementById("admSpLine").value = t.line_copy || "";
      document.getElementById("admSpVisual").value = t.visual_prompt || "";
      this.state.modalSlidesDraft = JSON.parse(JSON.stringify(t.carousel_slides || []));
      this.state.modalSlideIdx = 0;
      this.renderModalSlidesEditor();
      return;
    }

    const res = await this.api("/api/social-posts", {
      method: "POST",
      body: JSON.stringify({
        slot_day: t.slot_day,
        scheduled_date: sched,
        platform: t.platform,
        column_theme: t.column_theme,
        linked_ref: t.linked_ref,
        topic_axis: t.topic_axis,
        proposer: t.proposer || "系統雙軸建議",
        title: t.title,
        idea_notes: t.idea_notes,
        ig_copy: t.ig_copy,
        fb_copy: t.fb_copy,
        line_copy: t.line_copy,
        visual_prompt: t.visual_prompt,
        carousel_slides: t.carousel_slides,
        approval_status: "點子收集中",
      }),
    });
    this.state.selectedBrandPostId = res.item?.id || this.state.selectedBrandPostId;
    this.notify(`已將推薦選題加入議題看板（#${res.item?.id}）。`);
    await Promise.all([this.loadSocialPosts(), this.loadOverview()]);
  },

  toggleSocialApiDrawer() {
    const el = document.getElementById("spIntegrationDrawer");
    if (!el) return;
    el.style.display = el.style.display === "none" ? "block" : "none";
  },

  async saveSocialApiSettings(e) {
    e.preventDefault();
    if (!this.isAdmin()) {
      this.notify("權限攔截：僅限管理員 (admin) 可儲存官方 API 金鑰設定。");
      return;
    }
    const payload = {
      meta_page_id: document.getElementById("spApiMetaPageId").value.trim(),
      meta_business_suite_url: document.getElementById("spApiMetaSuiteUrl").value.trim(),
    };
    const mTok = document.getElementById("spApiMetaToken").value.trim();
    const lTok = document.getElementById("spApiLineToken").value.trim();
    if (mTok) payload.meta_access_token = mTok;
    if (lTok) payload.line_channel_access_token = lTok;

    await this.api("/api/site-settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    document.getElementById("spApiMetaToken").value = "";
    document.getElementById("spApiLineToken").value = "";
    this.notify("已儲存社群排程入口與預留 API 金鑰設定。");
    await Promise.all([this.loadSocialPosts(), this.loadSiteSettings(), this.loadAuditLogs()]);
  },

  async loadSocialPosts() {
    const topic_axis = document.getElementById("admSpFilterAxis")?.value || "ALL";
    const approval_status = document.getElementById("admSpFilterAppr")?.value || "ALL";
    const filter_mode = document.getElementById("admSpFilterMode")?.value || "ALL";
    const params = new URLSearchParams({ topic_axis, approval_status, filter_mode });

    const data = await this.api(`/api/social-posts?${params.toString()}`);
    this.state.socialPosts = data.items || [];
    this.state.socialSummary = data.summary || {};

    const s = this.state.socialSummary;
    const elTot = document.getElementById("spKpiTotal");
    if (elTot) {
      elTot.textContent = `${s.total ?? 0} 篇議題`;
      document.getElementById("spKpiAxisSub").textContent =
        `宜蘭出國剛需 ${s.axis_utility ?? 0} 篇 ｜ 日本秘境微包團 ${s.axis_japan ?? 0} 篇`;
      document.getElementById("spKpiPending").textContent = `${s.pending_family ?? 0} 篇待審`;
      document.getElementById("spKpiReadySub").textContent =
        `家人已核准待發：${s.approved_ready ?? 0} 篇 ｜ 點子收集中：${s.idea_collecting ?? 0} 篇`;
      document.getElementById("spKpiNeed7d").textContent = `${s.needs_7day_metrics ?? 0} 篇待回填`;
      document.getElementById("spKpiConv").textContent = `${s.total_web_conversions ?? 0} 單官網轉換`;
      document.getElementById("spKpiBoostSub").textContent =
        `宜蘭縣 30–65 歲小額助推贏家：${s.boost_winners ?? 0} 篇`;
    }

    if (data.integration_info) {
      const info = data.integration_info;
      const suiteBtn = document.getElementById("spMetaSuiteBtn");
      if (suiteBtn && info.meta_business_suite_url) suiteBtn.href = info.meta_business_suite_url;
      const suiteInp = document.getElementById("spApiMetaSuiteUrl");
      if (suiteInp && info.meta_business_suite_url) suiteInp.value = info.meta_business_suite_url;
      const pageInp = document.getElementById("spApiMetaPageId");
      if (pageInp) pageInp.value = info.meta_page_id || "";
      const noteEl = document.getElementById("spApiStatusNote");
      if (noteEl) {
        noteEl.textContent = `目前串接狀態：Meta Graph API（${info.has_meta_token ? "已填入權杖" : "尚未填入・採 Meta Business Suite 免費排程"}）｜ LINE Messaging API（${info.has_line_token ? "已填入權杖" : "尚未填入・採 LINE 官方後台發佈"}）`;
      }
    }

    const tbody = document.getElementById("admSocialPostsBody");
    if (!this.state.socialPosts.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:1.35rem; color:var(--ad-muted);">目前篩選條件下尚無社群議題，可點選右上角「雙軸選題推薦庫」或「新增社群議題」。</td></tr>`;
    } else {
      tbody.innerHTML = this.state.socialPosts
        .map((p) => {
          const isUtil = p.topic_axis === "宜蘭出國實用剛需";
          const appr = p.approval_status || "草稿待家人審核";
          const dotCls =
            appr === "已發佈" || appr === "家人已核准待發"
              ? "s-green"
              : appr === "草稿待家人審核"
              ? "s-amber"
              : "s-muted";

          let gateHtml = "";
          if (this.isFamilyApprover()) {
            const btns = [];
            if (appr !== "家人已核准待發" && appr !== "已發佈") {
              btns.push(
                `<button type="button" class="btn btn-sm btn-green" onclick="ADM.familyApproveSocialPost(${p.id}, '家人已核准待發')">核准放行待發</button>`
              );
            }
            if (appr !== "已發佈") {
              btns.push(
                `<button type="button" class="btn btn-sm btn-navy" onclick="ADM.familyApproveSocialPost(${p.id}, '已發佈')">核准並標記已發佈</button>`
              );
            }
            if (appr !== "暫緩不發") {
              btns.push(
                `<button type="button" class="btn btn-sm" onclick="ADM.familyApproveSocialPost(${p.id}, '暫緩不發')">暫緩</button>`
              );
            }
            gateHtml = `<div style="display:flex; gap:0.3rem; flex-wrap:wrap; margin-top:0.35rem;">${btns.join("")}</div>`;
          } else {
            if (appr === "點子收集中" || appr === "暫緩不發") {
              gateHtml = `<div style="margin-top:0.35rem;"><button type="button" class="btn btn-sm btn-terra" onclick="ADM.submitForFamilyReview(${p.id})">送交家人審核</button></div>`;
            } else if (appr === "草稿待家人審核") {
              gateHtml = `<div style="font-size:0.76rem; color:var(--ad-muted); margin-top:0.25rem;">等待老闆爸爸或導遊哥哥核准放行</div>`;
            }
          }

          let metricsHtml = "";
          if (p.needs_7day_metrics) {
            metricsHtml = `
              <div class="status-text s-amber"><span class="s-dot"></span>已發佈滿 ${p.days_since_published} 天・待回填成效</div>
              <div style="margin-top:0.3rem;">
                <button type="button" class="btn btn-sm btn-terra" onclick="ADM.openSpMetricsModal(${p.id})">回填滿 7 天成效</button>
              </div>`;
          } else if (p.metrics_recorded) {
            metricsHtml = `
              <div style="font-size:0.8rem; line-height:1.45;">
                IG 觸及 <strong>${Number(p.ig_reach).toLocaleString()}</strong> / 收藏 <strong>${p.ig_saves}</strong><br/>
                FB 觸及 <strong>${Number(p.fb_reach).toLocaleString()}</strong> / 互動 <strong>${p.fb_engagements}</strong> ｜ LINE 點擊 <strong>${p.line_clicks}</strong>
              </div>
              ${p.is_boost_winner ? `<div class="boost-flag">宜蘭 30–65 歲小額助推贏家</div>` : ""}
              <div style="margin-top:0.25rem;"><button type="button" class="btn btn-sm" onclick="ADM.openSpMetricsModal(${p.id})">修改數據</button></div>`;
          } else {
            metricsHtml = `
              <div style="font-size:0.78rem; color:var(--ad-muted);">${appr === "已發佈" ? "發佈未滿 7 天（可提前登錄）" : "待發佈滿 7 天後回填"}</div>
              <div style="margin-top:0.25rem;"><button type="button" class="btn btn-sm" onclick="ADM.openSpMetricsModal(${p.id})">登錄成效</button></div>`;
          }

          return `
          <tr>
            <td style="min-width:165px;">
              <span class="axis-badge ${isUtil ? "axis-utility" : "axis-japan"}">${this.esc(p.topic_axis)}</span>
              <div style="font-size:0.8rem; font-weight:700; margin-top:0.3rem;">${this.esc(p.slot_day)} · ${this.esc(p.platform)}</div>
              <div style="font-size:0.76rem; color:var(--ad-muted);">提案：${this.esc(p.proposer || p.author)}</div>
            </td>
            <td style="max-width:340px;">
              <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(p.title)}</div>
              ${p.idea_notes ? `<div style="font-size:0.79rem; color:var(--ad-muted); margin-top:0.2rem;">筆記：${this.esc(p.idea_notes)}</div>` : ""}
              <div style="margin-top:0.3rem; display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
                <code style="font-size:0.75rem; color:var(--ad-navy); background:#F0F4F8; padding:0.1rem 0.35rem; border-radius:3px;">/?ref_post=${p.id}</code>
                <button type="button" class="btn btn-sm" style="padding:0.14rem 0.45rem; font-size:0.75rem;" onclick="ADM.copyRefPostUrl(${p.id})">複製專屬追蹤連結</button>
              </div>
            </td>
            <td style="min-width:190px;">
              <span class="status-text ${dotCls}"><span class="s-dot"></span>${this.esc(appr)}</span>
              <div style="font-size:0.76rem; color:var(--ad-muted); margin-top:0.18rem;">
                預計：${this.esc(p.scheduled_date)}${p.published_date ? ` ｜ 實發：${this.esc(p.published_date)}` : ""}
              </div>
              ${p.approved_by ? `<div style="font-size:0.75rem; color:var(--ad-green);">把關：${this.esc(p.approved_by)}</div>` : ""}
              ${gateHtml}
            </td>
            <td style="min-width:205px;">${metricsHtml}</td>
            <td class="num" style="white-space:nowrap;">
              <div style="font-size:1.08rem; font-weight:700; color:${p.web_conversions > 0 ? "var(--ad-green)" : "var(--ad-muted)"};">${p.web_conversions} 單</div>
              <div style="font-size:0.74rem; color:var(--ad-muted);">官網預約歸因</div>
            </td>
            <td style="min-width:155px;">
              <div style="display:flex; flex-direction:column; gap:0.32rem;">
                <button type="button" class="btn btn-sm btn-navy" onclick="ADM.focusInlineBrandCard(${p.id})">預覽／下載圖卡 PNG</button>
                <div style="display:flex; gap:0.3rem;">
                  <button type="button" class="btn btn-sm" onclick="ADM.openSocialTopicModal(${p.id})">編輯詳情</button>
                  <button type="button" class="btn btn-sm btn-danger-text" onclick="ADM.deleteSocialPost(${p.id})">刪除</button>
                </div>
              </div>
            </td>
          </tr>`;
        })
        .join("");
    }

    this.syncInlineBrandStudio();
  },

  copyRefPostUrl(postId) {
    const url = `${window.location.origin}/?ref_post=${postId}`;
    this.copyTextToClipboard(url, `已複製貼文專屬官網歸因連結：${url}`);
  },

  async saveSocialPost(e) {
    e.preventDefault();
    const id = document.getElementById("admSpId").value;
    const payload = {
      slot_day: document.getElementById("admGenSlot").value,
      scheduled_date: document.getElementById("admSpDate").value.trim(),
      platform: document.getElementById("admSpPlat").value,
      topic_axis: document.getElementById("admSpAxis").value,
      proposer: document.getElementById("admSpProposer").value.trim(),
      column_theme: this.state.lastGenTheme || document.getElementById("admSpAxis").value,
      linked_ref: document.getElementById("admSpRef").value.trim(),
      approval_status: document.getElementById("admSpApprStatus").value,
      title: document.getElementById("admSpTitle").value.trim(),
      idea_notes: document.getElementById("admSpIdeaNotes").value.trim(),
      ig_copy: document.getElementById("admSpIg").value.trim(),
      fb_copy: document.getElementById("admSpFb").value.trim(),
      line_copy: document.getElementById("admSpLine").value.trim(),
      visual_prompt: document.getElementById("admSpVisual").value.trim(),
      carousel_slides: this.state.modalSlidesDraft,
    };

    try {
      let savedId = Number(id || 0);
      if (id) {
        await this.api(`/api/social-posts/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        const res = await this.api("/api/social-posts", { method: "POST", body: JSON.stringify(payload) });
        savedId = res.item?.id || 0;
      }
      if (savedId) this.state.selectedBrandPostId = savedId;
      this.closeModal("socialTopicModal");
      this.notify("社群議題與 5 頁品牌圖卡結構已儲存。");
      await Promise.all([this.loadSocialPosts(), this.loadOverview()]);
    } catch (err) {
      this.notify(err.message);
    }
  },

  async submitForFamilyReview(id) {
    await this.api(`/api/social-posts/${id}`, {
      method: "PUT",
      body: JSON.stringify({ approval_status: "草稿待家人審核" }),
    });
    this.notify("已送交家人審核（請老闆爸爸或導遊哥哥核准放行）。");
    await Promise.all([this.loadSocialPosts(), this.loadOverview()]);
  },

  async familyApproveSocialPost(id, targetStatus) {
    try {
      await this.api(`/api/social-posts/${id}/approve`, {
        method: "POST",
        body: JSON.stringify({ approval_status: targetStatus }),
      });
      this.notify(`已完成家人把關裁示：${targetStatus}`);
      await Promise.all([
        this.loadSocialPosts(),
        this.loadOverview(),
        ...(this.isAdmin() ? [this.loadAuditLogs()] : []),
      ]);
    } catch (err) {
      this.notify(err.message);
    }
  },

  openSpMetricsModal(id) {
    const p = this.state.socialPosts.find((x) => x.id === id);
    if (!p) return;
    document.getElementById("spmPostId").value = p.id;
    document.getElementById("spMetricsModalTitle").textContent = `回填 7 日成效數據：#${p.id} ${p.title.slice(0, 22)}`;
    document.getElementById("spmIgReach").value = Number(p.ig_reach || 0);
    document.getElementById("spmIgSaves").value = Number(p.ig_saves || 0);
    document.getElementById("spmFbReach").value = Number(p.fb_reach || 0);
    document.getElementById("spmFbEng").value = Number(p.fb_engagements || 0);
    document.getElementById("spmLineClicks").value = Number(p.line_clicks || 0);
    document.getElementById("spmBoostWinner").checked = Boolean(p.is_boost_winner);
    this.openModal("spMetricsModal");
  },

  async submitSocialMetrics(e) {
    e.preventDefault();
    const id = Number(document.getElementById("spmPostId").value);
    await this.api(`/api/social-posts/${id}/metrics`, {
      method: "POST",
      body: JSON.stringify({
        ig_reach: Number(document.getElementById("spmIgReach").value || 0),
        ig_saves: Number(document.getElementById("spmIgSaves").value || 0),
        fb_reach: Number(document.getElementById("spmFbReach").value || 0),
        fb_engagements: Number(document.getElementById("spmFbEng").value || 0),
        line_clicks: Number(document.getElementById("spmLineClicks").value || 0),
        is_boost_winner: document.getElementById("spmBoostWinner").checked,
      }),
    });
    this.closeModal("spMetricsModal");
    this.notify("已儲存發佈滿 7 天成效數據與宜蘭小額助推標記。");
    await Promise.all([this.loadSocialPosts(), this.loadOverview()]);
  },

  async deleteSocialPost(id) {
    if (!confirm("確定刪除此筆社群議題嗎？")) return;
    await this.api(`/api/social-posts/${id}`, { method: "DELETE" });
    await Promise.all([this.loadSocialPosts(), this.loadOverview()]);
  },

  // --- 模組二：純前端 HTML5 Canvas 1080 × 1350 富元標準品牌圖卡繪製與一鍵下載 PNG ---
  syncInlineBrandStudio() {
    const sel = document.getElementById("bcPostSelect");
    if (!sel) return;
    const posts = this.state.socialPosts || [];
    if (!posts.length) {
      sel.innerHTML = `<option value="">尚無可預覽之社群議題</option>`;
      return;
    }
    if (!this.state.selectedBrandPostId || !posts.some((x) => x.id === this.state.selectedBrandPostId)) {
      this.state.selectedBrandPostId = posts[0].id;
    }
    sel.innerHTML = posts
      .map(
        (p) =>
          `<option value="${p.id}" ${p.id === this.state.selectedBrandPostId ? "selected" : ""}>#${p.id} [${this.esc(p.topic_axis)}] ${this.esc(p.title)}</option>`
      )
      .join("");
    this.syncInlineSlideInputs();
    this.renderInlineBrandCard();
  },

  selectBrandCardPost(postId) {
    this.state.selectedBrandPostId = Number(postId);
    this.state.inlineSlideIdx = 0;
    this.syncInlineSlideInputs();
    this.renderInlineBrandCard();
  },

  focusInlineBrandCard(postId) {
    this.selectBrandCardPost(postId);
    const studio = document.getElementById("inlineBrandCardStudio");
    if (studio) studio.scrollIntoView({ behavior: "smooth", block: "start" });
  },

  setInlineCardMode(mode) {
    this.state.inlineCardMode = mode;
    document.getElementById("btnInlineModeCarousel")?.classList.toggle("btn-navy", mode === "carousel");
    document.getElementById("btnInlineModeLine")?.classList.toggle("btn-navy", mode === "line_senior");
    const cWrap = document.getElementById("inlineCarouselControls");
    const lHint = document.getElementById("inlineLineModeHint");
    const dlAll = document.getElementById("btnInlineDownloadAll5");
    if (cWrap) cWrap.style.display = mode === "carousel" ? "block" : "none";
    if (lHint) lHint.style.display = mode === "line_senior" ? "block" : "none";
    if (dlAll) dlAll.style.display = mode === "carousel" ? "inline-flex" : "none";
    this.renderInlineBrandCard();
  },

  setInlineSlideIdx(idx) {
    this.state.inlineSlideIdx = idx;
    this.syncInlineSlideInputs();
    this.renderInlineBrandCard();
  },

  getActiveInlinePost() {
    return (this.state.socialPosts || []).find((x) => x.id === this.state.selectedBrandPostId) || this.state.socialPosts[0] || null;
  },

  syncInlineSlideInputs() {
    const p = this.getActiveInlinePost();
    if (!p) return;
    const idx = this.state.inlineSlideIdx || 0;
    document.querySelectorAll("#inlineSlideTabs .slide-tab-btn").forEach((b, i) => {
      b.classList.toggle("active", i === idx);
    });
    const slides = p.carousel_slides || this.defaultFiveSlides(p.title, p.topic_axis);
    const cur = slides[idx] || { heading: "", body: "" };
    const lbl = document.getElementById("inlineSlideHeadingLbl");
    const hInp = document.getElementById("inlineSlideHeadingInp");
    const bInp = document.getElementById("inlineSlideBodyInp");
    if (lbl) lbl.textContent = `第 ${idx + 1} 頁 (${String(idx + 1).padStart(2, "0")}/05) 圖卡標題（即時連動右側預覽）`;
    if (hInp) hInp.value = cur.heading || "";
    if (bInp) bInp.value = cur.body || "";
  },

  onInlineSlideTextEdit() {
    const p = this.getActiveInlinePost();
    if (!p) return;
    if (!Array.isArray(p.carousel_slides) || p.carousel_slides.length < 5) {
      p.carousel_slides = this.defaultFiveSlides(p.title, p.topic_axis);
    }
    const idx = this.state.inlineSlideIdx || 0;
    p.carousel_slides[idx] = {
      heading: document.getElementById("inlineSlideHeadingInp")?.value || "",
      body: document.getElementById("inlineSlideBodyInp")?.value || "",
    };
    this.renderInlineBrandCard();
  },

  async saveInlineSlidesToPost() {
    const p = this.getActiveInlinePost();
    if (!p) return;
    await this.api(`/api/social-posts/${p.id}`, {
      method: "PUT",
      body: JSON.stringify({ carousel_slides: p.carousel_slides }),
    });
    this.notify(`已將五頁圖卡文字儲存至議題 #${p.id}。`);
    await this.loadSocialPosts();
  },

  copyPostCleanCaption() {
    const p = this.getActiveInlinePost();
    if (!p) return;
    const link = `${window.location.origin}/?ref_post=${p.id}`;
    const baseCopy = (this.state.inlineCardMode === "line_senior" ? p.line_copy : p.fb_copy || p.ig_copy) || p.title;
    const text = `${baseCopy}\n\n富元官方網站透明報價與免預付卡位：${link}`;
    this.copyTextToClipboard(text, `已複製議題 #${p.id} 乾淨文案與專屬追蹤連結。`);
  },

  renderInlineBrandCard() {
    const canvas = document.getElementById("inlineBrandCardCanvas");
    const p = this.getActiveInlinePost();
    if (!canvas || !p) return;
    this.drawBrandCardToCanvas(
      canvas,
      p,
      this.state.inlineCardMode,
      this.state.inlineSlideIdx
    );
  },

  drawRoundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  },

  drawFuYuanVectorLogo(ctx, x, y, size) {
    ctx.save();
    const scale = size / 272;
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // 香檳暖金外框
    this.drawRoundRectPath(ctx, 0, 0, 272, 272, 68);
    ctx.fillStyle = "#C88A36";
    ctx.fill();

    // 深海藍主體
    this.drawRoundRectPath(ctx, 11, 11, 250, 250, 58);
    const grad = ctx.createLinearGradient(11, 11, 261, 261);
    grad.addColorStop(0, "#0F3554");
    grad.addColorStop(1, "#234C76");
    ctx.fillStyle = grad;
    ctx.fill();

    // 內圈細金框
    this.drawRoundRectPath(ctx, 38, 38, 196, 196, 42);
    ctx.strokeStyle = "rgba(200, 138, 54, 0.85)";
    ctx.lineWidth = 3;
    ctx.stroke();

    // 1998 經典書法波浪飛鳥與晨曦暖金圓日向量圖騰
    ctx.save();
    ctx.translate(56, 52);
    ctx.scale(0.245, 0.245);

    if (typeof Path2D !== "undefined") {
      const brow = new Path2D(
        "M 430 292 C 436 234, 478 202, 536 206 C 562 208, 582 218, 592 232 C 572 220, 544 216, 516 224 C 484 233, 458 256, 444 288 C 439 299, 429 301, 430 292 Z"
      );
      ctx.fillStyle = "#C88A36";
      ctx.fill(brow);

      ctx.beginPath();
      ctx.arc(552, 276, 54, 0, Math.PI * 2);
      ctx.fillStyle = "#C88A36";
      ctx.fill();

      const wave = new Path2D(
        "M 22 142 C 22 62, 102 10, 214 10 C 322 10, 412 68, 504 104 C 548 121, 580 116, 580 92 C 580 68, 546 48, 504 34 C 496 31, 498 22, 510 23 C 568 30, 616 64, 616 108 C 616 158, 560 188, 468 190 C 418 191, 396 196, 392 216 C 386 248, 416 298, 456 358 C 502 426, 524 486, 508 552 C 496 600, 464 628, 438 636 C 446 622, 452 610, 450 604 C 424 636, 376 650, 314 650 C 198 650, 82 590, 62 496 C 52 450, 76 410, 114 364 C 146 325, 158 306, 144 294 C 124 278, 80 306, 46 364 C 36 380, 22 376, 28 356 C 56 294, 116 258, 178 262 C 242 266, 284 316, 276 376 C 268 432, 206 490, 192 544 C 180 590, 236 626, 312 624 C 386 622, 432 580, 424 522 C 416 466, 344 402, 314 328 C 296 284, 304 234, 348 192 C 364 176, 360 168, 336 158 C 264 130, 194 102, 134 104 C 82 106, 46 134, 48 166 C 50 202, 98 228, 162 224 C 208 221, 246 202, 272 182 C 282 174, 292 182, 282 194 C 248 228, 194 246, 136 244 C 64 242, 22 200, 22 142 Z"
      );
      ctx.fillStyle = "#FAF7F2";
      ctx.fill(wave, "evenodd");
    }
    ctx.restore();
    ctx.restore();
  },

  wrapCanvasLines(ctx, text, maxWidth, maxLines = 8) {
    const paragraphs = String(text || "").split(/\r?\n/);
    const lines = [];
    const noStartPunct = /^[，。、：；）」】》]/;

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      let line = "";
      for (const ch of trimmed) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxWidth && line.length > 0) {
          if (noStartPunct.test(ch)) {
            lines.push(test);
            line = "";
          } else {
            lines.push(line);
            line = ch;
          }
          if (lines.length >= maxLines) return lines;
        } else {
          line = test;
        }
      }
      if (line) {
        lines.push(line);
        if (lines.length >= maxLines) return lines;
      }
    }
    return lines;
  },

  drawBrandCardToCanvas(canvas, postObj, mode = "carousel", slideIdx = 0) {
    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    const NAVY = "#0F3554";
    const CREAM = "#FAF7F2";
    const GOLD = "#C88A36";
    const INK = "#1C252C";
    const fontSans = "'Microsoft JhengHei UI', 'Noto Sans TC', 'PingFang TC', sans-serif";
    const fontSerif = "'Noto Serif TC', 'PMingLiU', 'Microsoft JhengHei UI', serif";

    const slides =
      Array.isArray(postObj.carousel_slides) && postObj.carousel_slides.length >= 5
        ? postObj.carousel_slides
        : this.defaultFiveSlides(postObj.title, postObj.topic_axis);
    const axis = postObj.topic_axis || "日本秘境與微包團招牌";

    // =====================================================
    // 模式 B：官方 LINE 長輩好讀單張大字轉傳卡 (1080 × 1350)
    // =====================================================
    if (mode === "line_senior") {
      ctx.fillStyle = CREAM;
      ctx.fillRect(0, 0, W, H);

      // 頂部深海藍橫幅
      ctx.fillStyle = NAVY;
      ctx.fillRect(0, 0, W, 224);
      ctx.fillStyle = GOLD;
      ctx.fillRect(0, 224, W, 12);

      this.drawFuYuanVectorLogo(ctx, 64, 42, 138);
      ctx.fillStyle = CREAM;
      ctx.font = `700 48px ${fontSerif}`;
      ctx.fillText("富元旅行社有限公司", 228, 112);
      ctx.fillStyle = "#DFB46E";
      ctx.font = `600 28px ${fontSans}`;
      ctx.fillText("1998 宜蘭羅東創立 · 交觀甲第 5968 號 · 長輩清晰好讀卡", 228, 166);

      // 外框裝飾線
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4;
      ctx.strokeRect(36, 268, W - 72, H - 564);

      // 大字主標題
      const cleanMainTitle = String(postObj.title || slides[0].heading).replace(/^[\[【].*?[\]】]\s*/, "");
      ctx.fillStyle = NAVY;
      ctx.font = `700 54px ${fontSans}`;
      const titleLines = this.wrapCanvasLines(ctx, cleanMainTitle, W - 168, 3);
      let curY = 358;
      titleLines.forEach((ln) => {
        ctx.fillText(ln, 84, curY);
        curY += 74;
      });

      // 暖金分隔線
      ctx.fillStyle = GOLD;
      ctx.fillRect(84, curY - 26, W - 168, 5);
      curY += 36;

      // 擷取 3 條超大字重點給長輩一眼看清
      const bulletPoints = slides.slice(1, 4).map((s) => `${s.heading}：${s.body}`);
      ctx.font = `600 39px ${fontSans}`;
      for (const bp of bulletPoints) {
        if (curY > H - 360) break;
        ctx.fillStyle = GOLD;
        ctx.fillRect(84, curY - 30, 18, 32);
        ctx.fillStyle = INK;
        const bLines = this.wrapCanvasLines(ctx, bp, W - 210, 3);
        bLines.forEach((bl) => {
          if (curY <= H - 330) {
            ctx.fillText(bl, 118, curY);
            curY += 56;
          }
        });
        curY += 24;
      }

      // 底部深海藍超大字門市與官方 LINE 聯絡資訊欄
      const footTop = H - 270;
      ctx.fillStyle = NAVY;
      ctx.fillRect(0, footTop, W, 270);
      ctx.fillStyle = GOLD;
      ctx.fillRect(0, footTop, W, 10);

      ctx.fillStyle = CREAM;
      ctx.font = `700 36px ${fontSans}`;
      ctx.fillText("門市位置：羅東高中正對面一樓（羅東鎮公正路 353 號）", 64, footTop + 76);

      ctx.fillStyle = "#ECC078";
      ctx.font = `700 46px ${fontSans}`;
      ctx.fillText("服務專線：03-961-6980 ｜ 官方 LINE：@rcl4844i", 64, footTop + 148);

      ctx.fillStyle = "#D6E2EE";
      ctx.font = `600 30px ${fontSans}`;
      ctx.fillText("詳細每日行程與透明報價請見富元官網連結，歡迎轉傳宜蘭親友參考", 64, footTop + 216);
      return;
    }

    // =====================================================
    // 模式 A：IG / FB 五頁滑動知識圖卡 (01/05 .. 05/05)
    // =====================================================
    const idx = Math.max(0, Math.min(4, Number(slideIdx || 0)));
    const pageNo = `${String(idx + 1).padStart(2, "0")}/05`;
    const slide = slides[idx] || { heading: "", body: "" };

    if (idx === 0) {
      // 第 1 頁 (01/05)：深海藍品牌封面卡
      ctx.fillStyle = NAVY;
      ctx.fillRect(0, 0, W, H);

      // 底部龜山島晨曦山海幾何意象
      ctx.beginPath();
      ctx.arc(840, 1020, 96, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(200, 138, 54, 0.28)";
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, 1180);
      ctx.bezierCurveTo(220, 1160, 380, 1030, 560, 1035);
      ctx.bezierCurveTo(730, 1040, 860, 1140, W, 1165);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fillStyle = "#17466E";
      ctx.fill();

      // 雙層暖金邊框
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4;
      ctx.strokeRect(44, 44, W - 88, H - 88);
      ctx.strokeStyle = "rgba(200, 138, 54, 0.42)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(60, 60, W - 120, H - 120);

      // 頂部標誌與頁碼
      this.drawFuYuanVectorLogo(ctx, 96, 104, 124);
      ctx.fillStyle = CREAM;
      ctx.font = `700 40px ${fontSerif}`;
      ctx.fillText("富元旅行社", 244, 158);
      ctx.fillStyle = "#DFB46E";
      ctx.font = `600 24px ${fontSans}`;
      ctx.fillText("FUHYUAN TRAVEL · 1998 宜蘭羅東創立", 244, 202);

      // 右上頁碼框
      this.drawRoundRectPath(ctx, W - 236, 112, 140, 64, 10);
      ctx.fillStyle = GOLD;
      ctx.fill();
      ctx.fillStyle = NAVY;
      ctx.font = `700 32px ${fontSans}`;
      ctx.fillText(pageNo, W - 210, 155);

      // 雙軸主題分類章
      this.drawRoundRectPath(ctx, 96, 310, 380, 62, 8);
      ctx.fillStyle = "rgba(200, 138, 54, 0.22)";
      ctx.fill();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#ECC078";
      ctx.font = `700 30px ${fontSans}`;
      ctx.fillText(axis, 122, 352);

      // 封面大標題
      const coverTitle = String(postObj.title || slide.heading).replace(/^[\[【].*?[\]】]\s*/, "");
      ctx.fillStyle = CREAM;
      ctx.font = `700 62px ${fontSerif}`;
      const hLines = this.wrapCanvasLines(ctx, coverTitle, W - 192, 4);
      let y = 472;
      hLines.forEach((ln) => {
        ctx.fillText(ln, 96, y);
        y += 88;
      });

      ctx.fillStyle = GOLD;
      ctx.fillRect(96, y - 34, 180, 6);
      y += 38;

      // 封面導言
      ctx.fillStyle = "#E6E0D4";
      ctx.font = `500 36px ${fontSans}`;
      const bLines = this.wrapCanvasLines(ctx, slide.body, W - 192, 4);
      bLines.forEach((ln) => {
        ctx.fillText(ln, 96, y);
        y += 58;
      });

      // 封面底部滑動引導
      ctx.fillStyle = "#ECC078";
      ctx.font = `700 32px ${fontSans}`;
      ctx.fillText("向右滑動閱讀五頁完整整理 →", 96, H - 150);
      ctx.fillStyle = "#CBD8E6";
      ctx.font = `500 26px ${fontSans}`;
      ctx.fillText("國立羅東高中正對面一樓門市 ｜ 交觀甲第 5968 號 ｜ 03-961-6980", 96, H - 98);
      return;
    }

    // 第 2 頁至第 5 頁：宣紙米白底色 + 深海藍頂欄 + 晨曦暖金點綴
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, W, 196);
    ctx.fillStyle = GOLD;
    ctx.fillRect(0, 196, W, 10);

    this.drawFuYuanVectorLogo(ctx, 68, 36, 122);
    ctx.fillStyle = CREAM;
    ctx.font = `700 38px ${fontSerif}`;
    ctx.fillText("富元旅行社 · 宜蘭羅東二十八年", 214, 96);
    ctx.fillStyle = "#DFB46E";
    ctx.font = `600 26px ${fontSans}`;
    ctx.fillText(`${axis} ｜ 交觀甲第 5968 號`, 214, 146);

    // 頁碼 02/05..05/05
    this.drawRoundRectPath(ctx, W - 216, 64, 148, 68, 10);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = NAVY;
    ctx.font = `700 34px ${fontSans}`;
    ctx.fillText(pageNo, W - 188, 110);

    if (idx < 4) {
      // 02/05 .. 04/05 內容知識卡
      const cardY = 264;
      const cardH = 880;
      this.drawRoundRectPath(ctx, 68, cardY, W - 136, cardH, 14);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = "#DFD6C7";
      ctx.lineWidth = 3;
      ctx.stroke();

      // 左側暖金立柱
      ctx.fillStyle = GOLD;
      ctx.fillRect(68, cardY + 36, 14, cardH - 72);

      ctx.fillStyle = GOLD;
      ctx.font = `700 30px ${fontSans}`;
      ctx.fillText(`KEY POINT 0${idx}`, 124, cardY + 92);

      ctx.fillStyle = NAVY;
      ctx.font = `700 50px ${fontSans}`;
      const hLines = this.wrapCanvasLines(ctx, slide.heading, W - 256, 3);
      let y = cardY + 174;
      hLines.forEach((ln) => {
        ctx.fillText(ln, 124, y);
        y += 72;
      });

      ctx.fillStyle = "#E6DEC8";
      ctx.fillRect(124, y - 24, W - 256, 4);
      y += 42;

      ctx.fillStyle = INK;
      ctx.font = `500 38px ${fontSans}`;
      const bLines = this.wrapCanvasLines(ctx, slide.body, W - 256, 7);
      bLines.forEach((ln) => {
        ctx.fillText(ln, 124, y);
        y += 66;
      });

      // 底部頁尾列
      ctx.fillStyle = NAVY;
      ctx.font = `700 28px ${fontSans}`;
      ctx.fillText("羅東高中正對面一樓門市（公正路 353 號）｜ 03-961-6980", 68, H - 86);
      ctx.fillStyle = GOLD;
      ctx.font = `700 28px ${fontSans}`;
      ctx.fillText("繼續滑動 →", W - 230, H - 86);
    } else {
      // 第 5 頁 (05/05 尾頁)：固定印上富元標準官網與官方 LINE 乾淨引導欄
      const topBoxY = 256;
      const topBoxH = 540;
      this.drawRoundRectPath(ctx, 68, topBoxY, W - 136, topBoxH, 14);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = GOLD;
      ctx.font = `700 28px ${fontSans}`;
      ctx.fillText("SUMMARY & STORE SERVICE · 安心服務承諾", 116, topBoxY + 76);

      ctx.fillStyle = NAVY;
      ctx.font = `700 48px ${fontSans}`;
      const hLines = this.wrapCanvasLines(ctx, slide.heading, W - 232, 2);
      let y = topBoxY + 152;
      hLines.forEach((ln) => {
        ctx.fillText(ln, 116, y);
        y += 68;
      });

      ctx.fillStyle = INK;
      ctx.font = `500 36px ${fontSans}`;
      const bLines = this.wrapCanvasLines(ctx, slide.body, W - 232, 4);
      y += 16;
      bLines.forEach((ln) => {
        ctx.fillText(ln, 116, y);
        y += 58;
      });

      // 尾頁標準行動指引深藍金框區（乾淨引導點擊主頁富元官網看透明價格或加官方 LINE）
      const ctaY = 842;
      const ctaH = 436;
      this.drawRoundRectPath(ctx, 68, ctaY, W - 136, ctaH, 16);
      ctx.fillStyle = NAVY;
      ctx.fill();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = "#ECC078";
      ctx.font = `700 34px ${fontSans}`;
      ctx.fillText("透明報價查詢與專人諮詢方式", 116, ctaY + 74);

      const mandatoryFooterText =
        "詳細每日行程與透明報價請見主頁富元官網連結，或搜尋官方 LINE：@rcl4844i｜羅東高中正對面一樓門市 03-961-6980";
      ctx.fillStyle = CREAM;
      ctx.font = `700 36px ${fontSans}`;
      const fLines = this.wrapCanvasLines(ctx, mandatoryFooterText, W - 232, 4);
      let fy = ctaY + 148;
      fLines.forEach((ln) => {
        ctx.fillText(ln, 116, fy);
        fy += 58;
      });

      ctx.fillStyle = GOLD;
      ctx.fillRect(116, ctaY + 332, W - 232, 3);

      ctx.fillStyle = "#CBD8E6";
      ctx.font = `600 26px ${fontSans}`;
      ctx.fillText(
        "宜蘭縣羅東鎮公正路 353 號 1 樓 · 交觀甲第 5968 號 · 品保協會會員 · 統編 16409828",
        116,
        ctaY + 386
      );
    }
  },

  triggerCanvasPngDownload(canvas, filename) {
    return new Promise((resolve) => {
      if (canvas.toBlob) {
        canvas.toBlob((blob) => {
          if (!blob) {
            resolve(false);
            return;
          }
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          resolve(true);
        }, "image/png");
      } else {
        const dataUrl = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.href = dataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        resolve(true);
      }
    });
  },

  async downloadCurrentBrandCard(source = "inline") {
    const isModal = source === "modal";
    const postObj = isModal ? this.buildDraftPostFromModal() : this.getActiveInlinePost();
    if (!postObj) return;
    const mode = isModal ? this.state.modalCardMode : this.state.inlineCardMode;
    const slideIdx = isModal ? this.state.modalSlideIdx : this.state.inlineSlideIdx;
    const canvas = document.getElementById(isModal ? "modalBrandCardCanvas" : "inlineBrandCardCanvas");
    if (!canvas) return;

    this.drawBrandCardToCanvas(canvas, postObj, mode, slideIdx);
    const fname =
      mode === "line_senior"
        ? `fuyuan_post_${postObj.id}_line_senior_1080x1350.png`
        : `fuyuan_post_${postObj.id}_slide_0${slideIdx + 1}_1080x1350.png`;
    await this.triggerCanvasPngDownload(canvas, fname);
    this.notify(`已匯出下載高解析度 PNG 圖卡：${fname}`);
  },

  async downloadAllFiveSlides(source = "inline") {
    const isModal = source === "modal";
    const postObj = isModal ? this.buildDraftPostFromModal() : this.getActiveInlinePost();
    if (!postObj) return;
    const offCanvas = document.createElement("canvas");
    offCanvas.width = 1080;
    offCanvas.height = 1350;

    for (let i = 0; i < 5; i++) {
      this.drawBrandCardToCanvas(offCanvas, postObj, "carousel", i);
      const fname = `fuyuan_post_${postObj.id}_slide_0${i + 1}_1080x1350.png`;
      await this.triggerCanvasPngDownload(offCanvas, fname);
      await new Promise((r) => setTimeout(r, 200));
    }
    this.notify(`已連續匯出全部 5 張 1080×1350 富元品牌知識圖卡 PNG。`);
  },

  copyTextToClipboard(text, okMsg = "已複製至剪貼簿。") {
    const fallbackCopy = () => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        const ok = document.execCommand("copy");
        this.notify(ok ? okMsg : "分享內容：" + text);
      } catch (_err) {
        this.notify("分享內容：" + text);
      } finally {
        ta.remove();
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => this.notify(okMsg))
        .catch(() => fallbackCopy());
      return;
    }
    fallbackCopy();
  },

  // =========================================================================
  // 4B. 舊客簡訊喚醒 ＆ 熟客／證件到期主動推廣清單 (Module 3: Outreach)
  // =========================================================================
  setOutreachTab(tab) {
    this.state.outreachTab = tab;
    ["listA", "listB", "listC"].forEach((k) => {
      document.getElementById(`otBtn-${k}`)?.classList.toggle("active", k === tab);
      document.getElementById(`pane-outreach-${k}`)?.classList.toggle("active", k === tab);
    });
  },

  setOutreachSmsTemplate(tpl) {
    this.state.outreachSmsTpl = tpl;
    document.getElementById("btnSmsTplNoUrl")?.classList.toggle("btn-navy", tpl === "no_url");
    document.getElementById("btnSmsTplUrl")?.classList.toggle("btn-navy", tpl === "whitelisted_url");
    this.renderOutreachTables();
  },

  async loadOutreachLists() {
    const data = await this.api("/api/outreach/lists");
    this.state.outreachLists = {
      passport_expiring: data.passport_expiring || [],
      line_regulars: data.line_regulars || [],
      sms_unawakened: data.sms_unawakened || [],
      counts: data.counts || {},
    };
    const c = this.state.outreachLists.counts;
    const elA = document.getElementById("otCntA");
    const elB = document.getElementById("otCntB");
    const elC = document.getElementById("otCntC");
    if (elA) elA.textContent = `${c.passport_expiring ?? 0} 位`;
    if (elB) elB.textContent = `${c.line_regulars ?? 0} 位`;
    if (elC) elC.textContent = `${c.sms_unawakened ?? 0} 位`;
    this.renderOutreachTables();
  },

  renderOutreachTables() {
    const { passport_expiring, line_regulars, sms_unawakened } = this.state.outreachLists;

    // 清單 A：護照半年內即將到期／已過期熟客
    const bodyA = document.getElementById("admOutreachBodyA");
    if (bodyA) {
      if (!passport_expiring.length) {
        bodyA.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:1.2rem; color:var(--ad-muted);">目前無護照半年內到期之已綁定 LINE 熟客。</td></tr>`;
      } else {
        bodyA.innerHTML = passport_expiring
          .map(
            (c, idx) => `
            <tr>
              <td style="min-width:150px;">
                <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(c.name)}</div>
                <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(c.org_title || c.category)}</div>
              </td>
              <td style="white-space:nowrap;">
                <div>${this.esc(c.phone)}</div>
                <div style="font-size:0.78rem; color:var(--ad-green);">LINE：${this.esc(c.line_name || "已綁定")}</div>
              </td>
              <td style="white-space:nowrap;">
                <span class="status-text s-red"><span class="s-dot"></span>${this.esc(c.passport_alert_label)}</span>
                <div style="font-size:0.76rem; color:var(--ad-muted);">效期迄：${this.esc(c.passport_expiry)}</div>
              </td>
              <td style="max-width:460px;">
                <div class="copy-script-box">${this.esc(c.outreach_message)}</div>
              </td>
              <td style="white-space:nowrap;">
                <div style="display:flex; flex-direction:column; gap:0.35rem;">
                  <button type="button" class="btn btn-sm btn-navy" onclick="ADM.copyOutreachItem('A', ${idx})">複製溫暖 LINE 提醒</button>
                  <button type="button" class="btn btn-sm btn-terra" onclick="ADM.quickPassportFromCust(${c.id})">轉建護照代辦單</button>
                </div>
              </td>
            </tr>`
          )
          .join("");
      }
    }

    // 清單 B：已加 LINE 歷史參團與連年機票熟客
    const bodyB = document.getElementById("admOutreachBodyB");
    if (bodyB) {
      if (!line_regulars.length) {
        bodyB.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:1.2rem; color:var(--ad-muted);">尚無已綁定 LINE 之熟客名單。</td></tr>`;
      } else {
        bodyB.innerHTML = line_regulars
          .map(
            (c, idx) => `
            <tr>
              <td style="min-width:160px;">
                <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(c.name)}</div>
                <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(c.category)} · LINE：${this.esc(c.line_name || "已綁定")}</div>
              </td>
              <td style="max-width:230px;">
                <div style="font-size:0.8rem; font-weight:600;">${this.esc(c.tags || c.org_title)}</div>
                <div style="font-size:0.76rem; color:var(--ad-terra);">${this.esc(c.dietary_notes)} ｜ ${this.esc(c.mobility_notes)}</div>
              </td>
              <td class="num" style="white-space:nowrap;">${this.fmt(c.total_spent)}</td>
              <td style="max-width:460px;">
                <div class="copy-script-box">${this.esc(c.outreach_message)}</div>
              </td>
              <td style="white-space:nowrap;">
                <button type="button" class="btn btn-sm btn-navy" onclick="ADM.copyOutreachItem('B', ${idx})">複製個人化問候語</button>
              </td>
            </tr>`
          )
          .join("");
      }
    }

    // 清單 C：未綁定 LINE 之歷史舊客 (line_bound = 0 防詐簡訊喚醒)
    const bodyC = document.getElementById("admOutreachBodyC");
    if (bodyC) {
      const useNoUrl = this.state.outreachSmsTpl === "no_url";
      if (!sms_unawakened.length) {
        bodyC.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:1.2rem; color:var(--ad-muted);">目前所有留有手機之歷史客戶皆已綁定官方 LINE。</td></tr>`;
      } else {
        bodyC.innerHTML = sms_unawakened
          .map((c, idx) => {
            const smsTxt = useNoUrl ? c.sms_no_url : c.sms_whitelisted;
            const smsLen = useNoUrl ? c.sms_no_url_len : c.sms_whitelisted_len;
            const lenBadge = useNoUrl
              ? `<span class="status-text s-green"><span class="s-dot"></span>共 ${smsLen} 字（≤70字單封計費・零網址 100% 防攔截）</span>`
              : `<span class="status-text s-amber"><span class="s-dot"></span>共 ${smsLen} 字（含官網網址・須先完成三竹企業白名單登錄）</span>`;
            return `
            <tr>
              <td style="min-width:170px;">
                <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(c.name)}</div>
                <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(c.org_title || c.category)}</div>
                <div style="font-size:0.75rem; color:var(--ad-muted);">來源：${this.esc(c.source)}</div>
              </td>
              <td style="white-space:nowrap; font-weight:700;">
                <div>${this.esc(c.normalized_phone)}</div>
                <div style="font-size:0.75rem; color:var(--ad-muted);">原檔：${this.esc(c.phone)}</div>
              </td>
              <td class="num" style="white-space:nowrap;">${this.fmt(c.total_spent)}</td>
              <td style="max-width:460px;">
                <div class="copy-script-box">${this.esc(smsTxt)}</div>
                <div style="margin-top:0.28rem;">${lenBadge}</div>
              </td>
              <td style="white-space:nowrap;">
                <div style="display:flex; flex-direction:column; gap:0.35rem;">
                  <button type="button" class="btn btn-sm" onclick="ADM.copyOutreachItem('C', ${idx})">複製此封簡訊</button>
                  <button type="button" class="btn btn-sm btn-green" onclick="ADM.markCustomerLineBound(${c.id}, '${this.esc(c.name)}')">標記已加 LINE</button>
                </div>
              </td>
            </tr>`;
          })
          .join("");
      }
    }
  },

  copyOutreachItem(listCode, idx) {
    const lists = this.state.outreachLists;
    if (listCode === "A") {
      const item = lists.passport_expiring[idx];
      if (item) this.copyTextToClipboard(item.outreach_message, `已複製「${item.name}」護照到期一對一 LINE 提醒文字。`);
    } else if (listCode === "B") {
      const item = lists.line_regulars[idx];
      if (item) this.copyTextToClipboard(item.outreach_message, `已複製「${item.name}」季節問候推薦文字。`);
    } else if (listCode === "C") {
      const item = lists.sms_unawakened[idx];
      if (item) {
        const txt = this.state.outreachSmsTpl === "no_url" ? item.sms_no_url : item.sms_whitelisted;
        this.copyTextToClipboard(txt, `已複製「${item.name}（${item.normalized_phone}）」簡訊內容。`);
      }
    }
  },

  async markCustomerLineBound(cid, cname) {
    await this.api(`/api/customers/${cid}/mark-line-bound`, {
      method: "POST",
      body: JSON.stringify({ line_name: `${cname}（已加官方LINE）` }),
    });
    this.notify(`已將「${cname}」標記為已綁定官方 LINE，並自動移入熟客池避免重複發送簡訊。`);
    await Promise.all([
      this.loadOutreachLists(),
      this.loadCustomers(),
      this.loadOverview(),
      ...(this.isAdmin() ? [this.loadAuditLogs()] : []),
    ]);
  },

  async exportOutreachSmsCsv() {
    const tpl = this.state.outreachSmsTpl || "no_url";
    if (!this.isAdmin()) {
      try {
        await this.api(`/api/outreach/export-sms-csv?template=${encodeURIComponent(tpl)}`);
      } catch (err) {
        this.notify(err.message);
      }
      return;
    }
    window.location.href = `/api/outreach/export-sms-csv?template=${encodeURIComponent(tpl)}`;
    this.notify("已通過管理員 (admin) 權限驗證，正在下載三竹／互動資通標準簡訊發送 CSV。");
    setTimeout(() => this.loadAuditLogs(), 600);
  },

  // =========================================================================
  // 5. 客戶資料管理（護照與身分證字號底層 ENCv1 加密保護）
  // =========================================================================
  async loadCustomers() {
    const category = document.getElementById("admCustCat").value;
    const alert = document.getElementById("admCustAlert").value;
    const q = document.getElementById("admCustQ").value.trim();
    const params = new URLSearchParams({ category, alert, q });
    const data = await this.api(`/api/customers?${params.toString()}`);
    this.state.customers = data.items || [];
    document.getElementById("admCustomersBody").innerHTML = this.state.customers
      .map((c) => {
        const cls =
          c.passport_alert_level === "ok"
            ? "s-green"
            : c.passport_alert_level === "warning_9m"
            ? "s-amber"
            : "s-red";
        return `
        <tr>
          <td>
            <div style="font-weight:700;">${this.esc(c.name)}</div>
            <div style="font-size:0.8rem; color:var(--ad-muted);">${this.esc(c.org_title || c.source)}</div>
          </td>
          <td>${this.esc(c.category)}</td>
          <td>
            <div>${this.esc(c.phone)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">${c.line_bound ? `LINE：${this.esc(c.line_name || "已綁定")}` : "未綁定 LINE"}</div>
          </td>
          <td style="max-width:240px;">
            <div>${this.esc(c.dietary_notes)}</div>
            <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(c.mobility_notes)}</div>
          </td>
          <td>
            <div style="font-size:0.78rem; color:var(--ad-muted);">身分證：${this.esc(c.id_number_masked)} ｜ 護照：${this.esc(c.passport_no_masked)}</div>
            <span class="status-text ${cls}"><span class="s-dot"></span>${this.esc(c.passport_alert_label)}</span>
          </td>
          <td class="num">${this.fmt(c.total_spent)}</td>
          <td>
            <div style="display:flex; gap:0.35rem;">
              ${c.passport_alert_level !== "ok" ? `<button type="button" class="btn btn-sm btn-terra" onclick="ADM.quickPassportFromCust(${c.id})">轉護照代辦單</button>` : ""}
              <button type="button" class="btn btn-sm" onclick="ADM.openCustomerModal(${c.id})">解密檢視／編輯</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async openCustomerModal(id = null) {
    document.getElementById("custId").value = id || "";
    if (id) {
      const res = await this.api(`/api/customers/${id}`);
      const c = res.item;
      document.getElementById("admCustModalTitle").textContent = `編輯客戶（已授權解密）：${c.name}`;
      document.getElementById("custName").value = c.name;
      document.getElementById("custCat").value = c.category;
      document.getElementById("custOrg").value = c.org_title;
      document.getElementById("custPhone").value = c.phone;
      document.getElementById("custNatId").value = c.national_id || "";
      document.getElementById("custPassNo").value = c.passport_no || "";
      document.getElementById("custPassExp").value = c.passport_expiry;
      document.getElementById("custDiet").value = c.dietary_notes;
      document.getElementById("custMob").value = c.mobility_notes;
      document.getElementById("custLine").checked = Boolean(c.line_bound);
      document.getElementById("custLineName").value = c.line_name;
      document.getElementById("custSpent").value = c.total_spent;
    } else {
      document.getElementById("admCustForm").reset();
      document.getElementById("custId").value = "";
      document.getElementById("admCustModalTitle").textContent = "新增客戶資料（證號自動 ENCv1 加密）";
    }
    this.openModal("customerModal");
  },

  async saveCustomer(e) {
    e.preventDefault();
    const id = document.getElementById("custId").value;
    const payload = {
      name: document.getElementById("custName").value.trim(),
      category: document.getElementById("custCat").value,
      org_title: document.getElementById("custOrg").value.trim(),
      phone: document.getElementById("custPhone").value.trim(),
      national_id: document.getElementById("custNatId").value.trim(),
      passport_no: document.getElementById("custPassNo").value.trim(),
      passport_expiry: document.getElementById("custPassExp").value,
      dietary_notes: document.getElementById("custDiet").value.trim(),
      mobility_notes: document.getElementById("custMob").value.trim(),
      line_bound: document.getElementById("custLine").checked,
      line_name: document.getElementById("custLineName").value.trim(),
      total_spent: Number(document.getElementById("custSpent").value || 0),
    };
    if (id) await this.api(`/api/customers/${id}`, { method: "PUT", body: JSON.stringify(payload) });
    else await this.api("/api/customers", { method: "POST", body: JSON.stringify(payload) });
    this.closeModal("customerModal");
    this.notify("客戶資料已透過 ENCv1 認證加密存入 SQLite。");
    await Promise.all([this.loadCustomers(), this.loadOutreachLists(), this.loadOverview()]);
  },

  async quickPassportFromCust(cid) {
    const c = this.state.customers.find((x) => x.id === cid);
    if (!c) return;
    const res = await this.api("/api/retail-orders", {
      method: "POST",
      body: JSON.stringify({
        order_type: "護照簽證代辦",
        customer_name: c.name,
        phone: c.phone,
        item_title: "成人晶片護照換發代辦 x 1 本（效期提醒轉單・含專人審件代辦費 400 元）",
        quantity: 1,
        total_price: 1700,
        supplier_cost: 1340,
      }),
    });
    this.notify(`已為 ${c.name} 建立護照代辦單 ${res.item.order_no}`);
    await Promise.all([this.loadRetailOrders(), this.loadOverview()]);
  },

  async exportCustomersCsv() {
    if (!this.isAdmin()) {
      try {
        await this.api("/api/customers/export-csv");
      } catch (err) {
        this.notify(err.message);
      }
      return;
    }
    window.location.href = "/api/customers/export-csv";
    this.notify("已通過管理員 (admin) 驗證，正在下載客戶備份 CSV。");
    setTimeout(() => this.loadAuditLogs(), 600);
  },

  // =========================================================================
  // 6. 日常收支、紅字沖正與薪資損益核算
  // =========================================================================
  async loadPayroll() {
    if (!this.isAdmin()) return;
    const data = await this.api("/api/payroll-settings");
    this.state.payroll = data.items || [];
    const s = data.summary;
    if (s) {
      document.getElementById("payrollSummaryText").textContent =
        `月度固定人事與店租管銷合計：${this.fmt(s.total_monthly_fixed)}（外聘員工 2 名月均 ${this.fmt(s.hired_employees_monthly)}｜哥哥系統津貼 ${this.fmt(s.brother_monthly)}｜爸爸 $0｜1樓店租與行銷 ${this.fmt(s.store_marketing_monthly)}）`;
    }
    this.recalcBrotherIncome();

    document.getElementById("admPayrollBody").innerHTML = this.state.payroll
      .map(
        (p) => `
        <tr>
          <td style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(p.member_title)}</td>
          <td>${this.esc(p.role_group)}</td>
          <td class="num">${this.fmt(p.base_salary)}</td>
          <td class="num">${this.fmt(p.employer_ins_pension)}</td>
          <td class="num">${this.fmt(p.allowance_bonus)}</td>
          <td class="num">${this.fmt(p.monthly_total)}</td>
          <td style="font-size:0.8rem; color:var(--ad-muted); max-width:300px;">${this.esc(p.description)}</td>
          <td>
            ${
              p.item_code === "STAFF-BOSS-DAD"
                ? `<span style="font-size:0.8rem; color:var(--ad-muted);">固定為 0</span>`
                : `<button type="button" class="btn btn-sm" onclick="ADM.openPayrollModal(${p.id})">調整</button>`
            }
          </td>
        </tr>`
      )
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  recalcBrotherIncome() {
    const broRow = (this.state.payroll || []).find((p) => p.item_code === "STAFF-FAM-BROTHER");
    const fixedRetainer = broRow ? Number(broRow.monthly_total || 15000) : 15000;
    const jpDays = Number(document.getElementById("broJpPaxDays")?.value || 0);
    const ldDays = Number(document.getElementById("broLdPaxDays")?.value || 0);
    const total = fixedRetainer + jpDays * 250 + ldDays * 100;
    const el = document.getElementById("broIncomeResult");
    if (el) {
      el.textContent = `哥哥預估月總收入：${this.fmt(total)}（${total >= 50000 ? "已達標月收 5 萬以上" : `距離 5 萬目標差 ${this.fmt(50000 - total)}`}）`;
      el.style.color = total >= 50000 ? "var(--ad-green)" : "var(--ad-amber)";
    }
  },

  openPayrollModal(id) {
    const p = this.state.payroll.find((x) => x.id === id);
    if (!p) return;
    document.getElementById("payId").value = p.id;
    document.getElementById("payModalTitle").textContent = `調整基準：${p.member_title}`;
    document.getElementById("payBase").value = p.base_salary;
    document.getElementById("payIns").value = p.employer_ins_pension;
    document.getElementById("payAllow").value = p.allowance_bonus;
    document.getElementById("payDesc").value = p.description;
    this.openModal("payrollModal");
  },

  async savePayrollSetting(e) {
    e.preventDefault();
    const id = document.getElementById("payId").value;
    await this.api(`/api/payroll-settings/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        base_salary: Number(document.getElementById("payBase").value || 0),
        employer_ins_pension: Number(document.getElementById("payIns").value || 0),
        allowance_bonus: Number(document.getElementById("payAllow").value || 0),
        description: document.getElementById("payDesc").value.trim(),
      }),
    });
    this.closeModal("payrollModal");
    this.notify("固定人事與管銷基準已更新。");
    await Promise.all([this.loadPayroll(), this.loadOverview()]);
  },

  async loadAccounting() {
    const scope = document.getElementById("admAccScope").value;
    const type = document.getElementById("admAccType").value;
    const q = document.getElementById("admAccQ").value.trim();
    const params = new URLSearchParams({ scope, type, q });
    const data = await this.api(`/api/accounting?${params.toString()}`);
    this.state.accounting = data.items || [];

    const pnl = scope === "month" ? data.month_pnl : data.annual_pnl;
    const annual = data.annual_pnl;

    document.getElementById("accLblRev").textContent = scope === "month" ? "本月總營業收入" : "年度累計總營業收入";
    document.getElementById("accValRev").textContent = this.fmt(pnl.total_revenue);
    document.getElementById("accNoteRev").textContent = `團費收款：${this.fmt(pnl.tour_revenue)}`;

    document.getElementById("accValSurf").textContent = this.fmt(pnl.surface_gross_profit);
    document.getElementById("accNoteDirect").textContent = `直接團控成本：${this.fmt(pnl.direct_tour_cost)}`;

    document.getElementById("accValReb").textContent = this.fmt(pnl.rebate_and_fee_total);
    document.getElementById("accNoteReb").textContent =
      `證件 ${this.fmt(pnl.passport_fee_income)}｜機票代售 ${this.fmt(pnl.ticket_rebate_income + pnl.cosell_rebate_income)}｜日本回扣 ${this.fmt(pnl.japan_rebate_income)}`;

    if (data.masked_owner_profit) {
      document.getElementById("accValOpex").textContent = "僅管理員可見";
      document.getElementById("accNotePayroll").textContent = "外聘員工薪資與管銷僅限 admin 檢視";
      document.getElementById("accValNet").textContent = "僅管理員可見";
      document.getElementById("accNoteGoal").textContent = "全社稅前淨利潤僅限 admin 檢視";
    } else {
      document.getElementById("accValOpex").textContent = this.fmt(pnl.opex_total);
      document.getElementById("accNotePayroll").textContent =
        `外聘員工 ${this.fmt(pnl.hired_staff_payroll)}｜哥哥 ${this.fmt(pnl.brother_payroll)}｜門市行銷 ${this.fmt(pnl.other_opex)}`;
      document.getElementById("accValNet").textContent = this.fmt(pnl.pre_tax_net_profit);
      document.getElementById("accNoteGoal").textContent =
        `年度累計淨利 ${this.fmt(annual.pre_tax_net_profit)}（達成率 ${annual.target_achievement_pct}%）`;
    }

    const tpBody = document.getElementById("admTourPaymentsBody");
    if (tpBody) {
      const tpRows = data.tour_payments_summary || [];
      tpBody.innerHTML = tpRows.map((tp) => {
        const bal = Number(tp.balance_due || 0);
        return `
        <tr>
          <td>
            <div style="font-weight:700;">${this.esc(tp.tour_code)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(tp.departure_date)}</div>
          </td>
          <td>${this.esc(tp.tour_name)}</td>
          <td>${this.esc(tp.operation_mode || "自組團體")}</td>
          <td class="num">${tp.order_count || 0} 單 / ${tp.total_pax || 0} 人</td>
          <td class="num">${this.fmt(tp.total_receivable)}</td>
          <td class="num" style="color:var(--ad-green); font-weight:700;">${this.fmt(tp.total_received)}</td>
          <td class="num" style="color:${bal > 0 ? "var(--ad-terra)" : "var(--ad-muted)"}; font-weight:700;">${this.fmt(bal)}</td>
        </tr>`;
      }).join("") || `<tr><td colspan="7" style="text-align:center; color:var(--ad-muted);">尚無開團收款資料</td></tr>`;
    }

    document.getElementById("admAccountingBody").innerHTML = this.state.accounting
      .map((a) => {
        const inc = a.entry_type === "INCOME";
        const isReversed = String(a.settlement_status || "").includes("沖正");
        const actionBtn = this.isAdmin()
          ? `<button type="button" class="btn btn-sm" onclick="ADM.reverseAccounting(${a.id})" ${isReversed ? "disabled" : ""}>紅字沖正</button>
             <button type="button" class="btn btn-sm btn-danger-text" onclick="ADM.deleteAccounting(${a.id})">硬刪除</button>`
          : `<button type="button" class="btn btn-sm btn-terra" onclick="ADM.reverseAccounting(${a.id})" ${isReversed ? "disabled" : ""}>紅字沖正留底</button>`;
        return `
        <tr>
          <td>${this.esc(a.entry_date)}</td>
          <td><span class="status-text ${inc ? "s-green" : "s-red"}"><span class="s-dot"></span>${inc ? "收入" : "支出"}</span></td>
          <td style="font-weight:600;">${this.esc(a.category)}</td>
          <td style="max-width:280px;">
            <div style="font-weight:700;">${this.esc(a.title)}</div>
            ${a.notes ? `<div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(a.notes)}</div>` : ""}
          </td>
          <td>${this.esc(a.tour_code)}</td>
          <td>${this.esc(a.counterparty)}</td>
          <td class="num">${a.currency === "JPY" ? `JPY ${Number(a.original_amount).toLocaleString()} @${a.exchange_rate}` : "TWD 1.0"}</td>
          <td class="num" style="color:${a.amount_twd < 0 ? "var(--ad-red)" : inc ? "var(--ad-green)" : "var(--ad-red)"};">${a.amount_twd >= 0 ? (inc ? "+" : "-") : ""}${this.fmt(a.amount_twd)}</td>
          <td>${this.esc(a.settlement_status)}</td>
          <td><div style="display:flex; gap:0.3rem;">${actionBtn}</div></td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  syncAccCats(selected = null) {
    const t = document.getElementById("accType").value;
    const expCats = this.isAdmin() ? ADM_EXPENSE_CATS_ADMIN : ADM_EXPENSE_CATS_STAFF;
    const cats = t === "INCOME" ? ADM_INCOME_CATS : expCats;
    const sel = document.getElementById("accCat");
    sel.innerHTML = cats.map((c) => `<option value="${c}">${c}</option>`).join("");
    if (selected && cats.includes(selected)) sel.value = selected;
    this.onAccCatChange();
  },

  onAccCatChange() {
    if (document.getElementById("accCat").value === "日本當地退佣回扣") {
      document.getElementById("accCurr").value = "JPY";
      document.getElementById("accRate").value = "0.215";
    }
    this.recalcAccTwd();
  },

  recalcAccTwd() {
    const curr = document.getElementById("accCurr").value;
    const orig = Number(document.getElementById("accOrig").value || 0);
    const rateEl = document.getElementById("accRate");
    if (curr === "TWD") {
      document.getElementById("accOrigLbl").textContent = "新台幣金額 (TWD) *";
      rateEl.value = "1.0";
      rateEl.readOnly = true;
      document.getElementById("accTwd").value = Math.round(orig);
    } else {
      document.getElementById("accOrigLbl").textContent = "日圓原幣金額 (JPY) *";
      rateEl.readOnly = false;
      if (Number(rateEl.value) === 1.0) rateEl.value = "0.215";
      document.getElementById("accTwd").value = Math.round(orig * Number(rateEl.value || 0.215));
    }
  },

  openAccountingModal(mode = "NORMAL") {
    document.getElementById("admAccForm").reset();
    document.getElementById("accId").value = "";
    document.getElementById("accDate").value = new Date().toISOString().slice(0, 10);
    if (mode === "JPY") {
      document.getElementById("admAccModalTitle").textContent = "登錄日本當地飯店／餐廳／免稅店日圓退佣回扣";
      document.getElementById("accType").value = "INCOME";
      this.syncAccCats("日本當地退佣回扣");
      document.getElementById("accCurr").value = "JPY";
      document.getElementById("accOrig").value = "160000";
      document.getElementById("accRate").value = "0.215";
      document.getElementById("accTitle").value = "九州團溫泉飯店訂房回扣與免稅店退佣結算";
      document.getElementById("accParty").value = "由布院合作旅館與免稅店";
      this.recalcAccTwd();
    } else {
      document.getElementById("admAccModalTitle").textContent = "新增日常收支分錄";
      document.getElementById("accType").value = "INCOME";
      this.syncAccCats("團費收款");
      document.getElementById("accCurr").value = "TWD";
      document.getElementById("accOrig").value = "43800";
      this.recalcAccTwd();
    }
    this.openModal("accountingModal");
  },

  async saveAccounting(e) {
    e.preventDefault();
    await this.api("/api/accounting", {
      method: "POST",
      body: JSON.stringify({
        entry_date: document.getElementById("accDate").value,
        entry_type: document.getElementById("accType").value,
        category: document.getElementById("accCat").value,
        tour_code: document.getElementById("accTour").value.trim(),
        title: document.getElementById("accTitle").value.trim(),
        counterparty: document.getElementById("accParty").value.trim(),
        currency: document.getElementById("accCurr").value,
        original_amount: Number(document.getElementById("accOrig").value || 0),
        exchange_rate: Number(document.getElementById("accRate").value || 1.0),
        amount_twd: Number(document.getElementById("accTwd").value || 0),
      }),
    });
    this.closeModal("accountingModal");
    this.notify("帳務分錄已寫入。");
    await Promise.all([this.loadAccounting(), this.loadOverview()]);
  },

  async deleteAccounting(id) {
    if (!confirm("確定硬刪除此筆會計分錄嗎？（僅管理員可執行）")) return;
    await this.api(`/api/accounting/${id}`, { method: "DELETE" });
    await Promise.all([this.loadAccounting(), this.loadOverview()]);
  },

  async exportAccountingCsv() {
    if (!this.isAdmin()) {
      try {
        await this.api("/api/accounting/export-csv");
      } catch (err) {
        this.notify(err.message);
      }
      return;
    }
    const scope = document.getElementById("admAccScope").value;
    window.location.href = `/api/accounting/export-csv?scope=${encodeURIComponent(scope)}`;
  },

  async reverseAccounting(id) {
    const reason = "收據或金額更正沖銷留底";
    await this.api(`/api/accounting/${id}/reverse`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
    this.notify("已開立紅字沖正單留存稽核軌跡，原分錄標記為已沖正作廢。");
    await Promise.all([
      this.loadAccounting(),
      this.loadOverview(),
      ...(this.isAdmin() ? [this.loadAuditLogs()] : []),
    ]);
  },

  // =========================================================================
  // 7. 前台常設收費表、社群連結與五款品牌標誌設定（admin 專屬）
  // =========================================================================
  async loadSiteSettings() {
    if (!this.isAdmin()) return;
    const data = await this.api("/api/site-settings");
    this.state.siteSettings = data.settings || {};
    this.state.logoOptions = data.logo_options || [];
    this.state.serviceRates = data.service_rates || [];

    const s = this.state.siteSettings;
    document.getElementById("setLineUrl").value = s.line_official_url || "";
    document.getElementById("setLineId").value = s.line_official_id || "";
    document.getElementById("setFbUrl").value = s.fb_page_url || "";
    document.getElementById("setIgUrl").value = s.ig_profile_url || "";
    document.getElementById("setStorePhone").value = s.store_phone || "";
    document.getElementById("setStoreHours").value = s.store_hours || "";
    document.getElementById("setStoreAddr").value = s.store_address || "";
    document.getElementById("setCompRep").value = s.company_representative || "陳慶元";
    document.getElementById("setTqaaNo").value = s.tqaa_member_no || "品保協會會員（宜 0028 號）";
    document.getElementById("setInsDisclosure").value =
      s.insurance_disclosure || "全團依法投保旅行業責任保險（500 萬意外險＋20 萬意外醫療）及履約保證保險";
    document.getElementById("setLineSecret").value = "";
    document.getElementById("setGeminiKey").value = "";
    document.getElementById("setGeminiKey").placeholder = data.has_gemini_key
      ? `已設定金鑰（${s.gemini_api_key}），留空維持現狀`
      : "選填（未填時自動使用內建離線規則解析器）";

    const bBadge = document.getElementById("backupStatusBadge");
    if (bBadge) {
      bBadge.textContent = `自動快照備份正常運作中（backups/ 現存 ${data.backups_count} 份快照，上限 14 份）`;
    }

    this.renderLogoSelector();
    this.renderServiceRates();
  },

  renderLogoSelector() {
    const active = this.state.siteSettings.active_logo || "logo-1998-gold-revival.svg";
    const grid = document.getElementById("logoSelectorGrid");
    if (!grid) return;
    grid.innerHTML = this.state.logoOptions
      .map((opt) => {
        const sel = opt.file === active;
        return `
        <div class="logo-choice-card ${sel ? "selected" : ""}" onclick="ADM.selectBrandLogo('${this.esc(opt.file)}')">
          <img src="/brand-logo/${this.esc(opt.file)}" alt="${this.esc(opt.label)}" />
          <div style="font-size:0.84rem; font-weight:700; color:var(--ad-navy-dark);">${this.esc(opt.label)}</div>
          <div style="font-size:0.75rem; color:var(--ad-muted);">${this.esc(opt.desc)}</div>
          <button type="button" class="btn btn-sm ${sel ? "btn-navy" : ""}" style="margin-top:auto;">
            ${sel ? "目前套用中" : "一鍵套用此標誌"}
          </button>
        </div>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async selectBrandLogo(logoFile) {
    await this.api("/api/site-settings", {
      method: "PUT",
      body: JSON.stringify({ active_logo: logoFile }),
    });
    const bust = `/brand-logo.svg?v=${encodeURIComponent(logoFile)}_${Date.now()}`;
    const topLogo = document.getElementById("admTopLogo");
    const loginLogo = document.getElementById("loginBrandLogo");
    if (topLogo) topLogo.src = bust;
    if (loginLogo) loginLogo.src = bust;
    this.notify(`已切換全站品牌標誌為：${logoFile}（前台官網已即時同步）。`);
    await Promise.all([this.loadSiteSettings(), this.loadAuditLogs()]);
  },

  async saveSiteSettings(e) {
    e.preventDefault();
    const payload = {
      line_official_url: document.getElementById("setLineUrl").value.trim(),
      line_official_id: document.getElementById("setLineId").value.trim(),
      fb_page_url: document.getElementById("setFbUrl").value.trim(),
      ig_profile_url: document.getElementById("setIgUrl").value.trim(),
      store_phone: document.getElementById("setStorePhone").value.trim(),
      store_hours: document.getElementById("setStoreHours").value.trim(),
      store_address: document.getElementById("setStoreAddr").value.trim(),
      company_representative: document.getElementById("setCompRep").value.trim(),
      tqaa_member_no: document.getElementById("setTqaaNo").value.trim(),
      insurance_disclosure: document.getElementById("setInsDisclosure").value.trim(),
    };
    const gk = document.getElementById("setGeminiKey").value.trim();
    if (gk) payload.gemini_api_key = gk;
    const ls = document.getElementById("setLineSecret").value.trim();
    if (ls) payload.line_channel_secret = ls;

    await this.api("/api/site-settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    this.notify("前台社群導流連結與門市設定已更新並即時同步官網。");
    await Promise.all([this.loadSiteSettings(), this.loadAuditLogs()]);
  },

  renderServiceRates() {
    const tbody = document.getElementById("admServiceRatesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.serviceRates
      .map((r) => {
        const isCustom = Number(r.total_price || 0) === 0;
        return `
        <tr>
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(r.name)}</div>
            <div style="font-size:0.76rem; color:var(--ad-muted);">${this.esc(r.code)}</div>
          </td>
          <td>${this.esc(r.category)}</td>
          <td class="num">${isCustom ? "—" : this.fmt(r.gov_fee)}</td>
          <td class="num">${isCustom ? "免詢價費" : this.fmt(r.service_fee)}</td>
          <td class="num" style="color:var(--ad-terra); font-weight:700;">${isCustom ? this.esc(r.price_label) : this.fmt(r.total_price)}</td>
          <td class="num">${isCustom ? "—" : this.fmt(r.supplier_cost)}</td>
          <td style="font-size:0.8rem; max-width:250px;">
            <div>${this.esc(r.work_days)}</div>
            <div style="color:var(--ad-muted);">${this.esc(r.docs_required)}</div>
          </td>
          <td><span class="status-text ${r.is_published ? "s-green" : "s-muted"}"><span class="s-dot"></span>${r.is_published ? "公開中" : "隱藏"}</span></td>
          <td>
            <div style="display:flex; gap:0.3rem;">
              <button type="button" class="btn btn-sm" onclick="ADM.openServiceRateModal(${r.id})">改價／編輯</button>
              <button type="button" class="btn btn-sm btn-danger-text" onclick="ADM.deleteServiceRate(${r.id})">刪除</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  recalcSrTotal() {
    const g = Number(document.getElementById("srGov").value || 0);
    const f = Number(document.getElementById("srFee").value || 0);
    if (g > 0 || f > 0) {
      document.getElementById("srTotal").value = g + f;
    }
  },

  openServiceRateModal(id = null) {
    document.getElementById("srId").value = id || "";
    if (id) {
      const r = this.state.serviceRates.find((x) => x.id === id);
      if (!r) return;
      document.getElementById("svcRateModalTitle").textContent = `編輯常設收費：${r.code}`;
      document.getElementById("srCode").value = r.code;
      document.getElementById("srCat").value = r.category;
      document.getElementById("srName").value = r.name;
      document.getElementById("srGov").value = r.gov_fee;
      document.getElementById("srFee").value = r.service_fee;
      document.getElementById("srTotal").value = r.total_price;
      document.getElementById("srCost").value = r.supplier_cost;
      document.getElementById("srLabel").value = r.price_label;
      document.getElementById("srDays").value = r.work_days;
      document.getElementById("srDocs").value = r.docs_required;
      document.getElementById("srPub").checked = Boolean(r.is_published);
    } else {
      document.getElementById("srCode").value = "";
      document.getElementById("srName").value = "";
      document.getElementById("srGov").value = 1300;
      document.getElementById("srFee").value = 400;
      document.getElementById("srTotal").value = 1700;
      document.getElementById("srCost").value = 1340;
      document.getElementById("srLabel").value = "";
      document.getElementById("srPub").checked = true;
      document.getElementById("svcRateModalTitle").textContent = "新增前台常設收費項目";
    }
    this.openModal("serviceRateModal");
  },

  async saveServiceRate(e) {
    e.preventDefault();
    const id = document.getElementById("srId").value;
    const payload = {
      code: document.getElementById("srCode").value.trim(),
      category: document.getElementById("srCat").value,
      name: document.getElementById("srName").value.trim(),
      gov_fee: Number(document.getElementById("srGov").value || 0),
      service_fee: Number(document.getElementById("srFee").value || 0),
      total_price: Number(document.getElementById("srTotal").value || 0),
      supplier_cost: Number(document.getElementById("srCost").value || 0),
      price_label: document.getElementById("srLabel").value.trim(),
      work_days: document.getElementById("srDays").value.trim(),
      docs_required: document.getElementById("srDocs").value.trim(),
      is_published: document.getElementById("srPub").checked,
    };
    if (id) await this.api(`/api/service-rates/${id}`, { method: "PUT", body: JSON.stringify(payload) });
    else await this.api("/api/service-rates", { method: "POST", body: JSON.stringify(payload) });
    this.closeModal("serviceRateModal");
    this.notify("前台常設收費項目已更新並即時同步官網。");
    await this.loadSiteSettings();
  },

  async deleteServiceRate(id) {
    if (!confirm("確定刪除此筆前台常設收費項目嗎？")) return;
    await this.api(`/api/service-rates/${id}`, { method: "DELETE" });
    await this.loadSiteSettings();
  },

  // =========================================================================
  // 8. 破底價簽核匣、員工帳號管理與資安稽核紀錄
  // =========================================================================
  async loadApprovals() {
    const data = await this.api("/api/approvals");
    this.state.approvals = data.items || [];
    const tbody = document.getElementById("admApprovalsBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.approvals
      .map((ap) => {
        const isPending = ap.status === "待老闆簽核";
        const cls = ap.status === "已核准放行" ? "s-green" : isPending ? "s-amber" : "s-red";
        const adminBtns =
          isPending && this.isAdmin()
            ? `<div style="display:flex; gap:0.35rem; margin-top:0.3rem;">
                 <button type="button" class="btn btn-sm btn-green" onclick="ADM.decideApproval(${ap.id}, '已核准放行')">核准放行</button>
                 <button type="button" class="btn btn-sm btn-danger-text" onclick="ADM.decideApproval(${ap.id}, '退回重議')">退回重議</button>
               </div>`
            : isPending
            ? `<div style="font-size:0.78rem; color:var(--ad-muted); margin-top:0.2rem;">等待管理員 (admin) 裁示</div>`
            : `<div style="font-size:0.78rem; color:var(--ad-muted); margin-top:0.2rem;">${this.esc(ap.reviewed_by)} (${this.esc(ap.reviewed_at)})</div>`;

        return `
        <tr>
          <td style="white-space:nowrap;">${this.esc(ap.created_at)}</td>
          <td>${this.esc(ap.requester_name)}</td>
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(ap.title)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">代碼：${this.esc(ap.item_ref)}</div>
          </td>
          <td class="num">
            <div>售價 ${this.fmt(ap.proposed_price)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">成本 ${this.fmt(ap.est_cost)}</div>
          </td>
          <td class="num" style="color:${ap.margin_pct < 12 ? "var(--ad-red)" : "var(--ad-green)"};">${ap.margin_pct}%</td>
          <td style="max-width:260px; font-size:0.84rem;">${this.esc(ap.reason)}</td>
          <td>
            <span class="status-text ${cls}"><span class="s-dot"></span>${this.esc(ap.status)}</span>
            ${adminBtns}
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  openLowMarginRequestModal() {
    this.openModal("lowMarginModal");
  },

  async saveLowMarginRequest(e) {
    e.preventDefault();
    await this.api("/api/approvals", {
      method: "POST",
      body: JSON.stringify({
        item_ref: document.getElementById("lmRef").value.trim(),
        margin_pct: Number(document.getElementById("lmPct").value || 0),
        title: document.getElementById("lmTitle").value.trim(),
        proposed_price: Number(document.getElementById("lmPrice").value || 0),
        est_cost: Number(document.getElementById("lmCost").value || 0),
        reason: document.getElementById("lmReason").value.trim(),
      }),
    });
    this.closeModal("lowMarginModal");
    this.notify("已送出破底價簽核申請，等待管理員審閱。");
    await this.refreshAll();
  },

  async decideApproval(id, status) {
    try {
      await this.api(`/api/approvals/${id}`, {
        method: "PUT",
        body: JSON.stringify({ status }),
      });
      this.notify(`已完成簽核裁示：${status}`);
      await Promise.all([
        this.loadApprovals(),
        this.loadItineraries(),
        this.loadAuditLogs(),
        this.loadOverview(),
      ]);
    } catch (err) {
      this.notify(err.message);
    }
  },

  async loadUsers() {
    if (!this.isAdmin()) return;
    const data = await this.api("/api/users");
    this.state.users = data.items || [];
    const tbody = document.getElementById("admUsersBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.users
      .map(
        (u) => `
        <tr>
          <td style="font-weight:700;">${this.esc(u.username)}</td>
          <td>${this.esc(u.display_name)}</td>
          <td><code>${this.esc(u.role)}</code> · ${this.esc(u.role_label)}</td>
          <td>
            <span class="status-text ${u.is_active ? "s-green" : "s-red"}">
              <span class="s-dot"></span>${u.is_active ? "啟用中" : "已停用"}
            </span>
          </td>
          <td>${this.esc(u.last_login_at || "尚未登入")}</td>
          <td>
            <button type="button" class="btn btn-sm" onclick="ADM.openUserModal(${u.id})">重設密碼／角色</button>
          </td>
        </tr>`
      )
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  openUserModal(uid = null) {
    document.getElementById("usrId").value = uid || "";
    const nameInput = document.getElementById("usrName");
    const pwInput = document.getElementById("usrPw");
    if (uid) {
      const u = this.state.users.find((x) => x.id === uid);
      if (!u) return;
      document.getElementById("usrModalTitle").textContent = `管理員工帳號：${u.username}`;
      nameInput.value = u.username;
      nameInput.readOnly = true;
      document.getElementById("usrRole").value = u.role;
      document.getElementById("usrDisplay").value = u.display_name;
      document.getElementById("usrActive").checked = Boolean(u.is_active);
      pwInput.required = false;
      pwInput.value = "";
    } else {
      nameInput.value = "";
      nameInput.readOnly = false;
      document.getElementById("usrRole").value = "op";
      document.getElementById("usrDisplay").value = "";
      document.getElementById("usrActive").checked = true;
      pwInput.required = true;
      pwInput.value = "";
      document.getElementById("usrModalTitle").textContent = "新增員工個人帳號";
    }
    this.openModal("userAccountModal");
  },

  async saveUserAccount(e) {
    e.preventDefault();
    const uid = document.getElementById("usrId").value;
    if (uid) {
      await this.api(`/api/users/${uid}`, {
        method: "PUT",
        body: JSON.stringify({
          role: document.getElementById("usrRole").value,
          display_name: document.getElementById("usrDisplay").value.trim(),
          new_password: document.getElementById("usrPw").value.trim(),
          is_active: document.getElementById("usrActive").checked,
        }),
      });
      this.notify("員工帳號與密碼雜湊設定已更新。");
    } else {
      await this.api("/api/users", {
        method: "POST",
        body: JSON.stringify({
          username: document.getElementById("usrName").value.trim(),
          role: document.getElementById("usrRole").value,
          display_name: document.getElementById("usrDisplay").value.trim(),
          password: document.getElementById("usrPw").value,
        }),
      });
      this.notify("已新增員工個人帳號。");
    }
    this.closeModal("userAccountModal");
    await Promise.all([this.loadUsers(), this.loadAuditLogs()]);
  },

  async loadAuditLogs() {
    if (!this.isAdmin()) return;
    const data = await this.api("/api/audit-logs");
    this.state.auditLogs = data.items || [];
    const tbody = document.getElementById("admAuditLogsBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.auditLogs
      .map((lg) => {
        const cls =
          lg.result_status === "權限攔截"
            ? "s-red"
            : lg.result_status === "沖正留底"
            ? "s-amber"
            : "s-green";
        return `
        <tr>
          <td style="white-space:nowrap;">${this.esc(lg.created_at)}</td>
          <td style="font-weight:600;">${this.esc(lg.actor_name)}</td>
          <td style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(lg.action_type)}</td>
          <td>${this.esc(lg.target_ref)}</td>
          <td style="max-width:340px;">${this.esc(lg.detail)}</td>
          <td><span class="status-text ${cls}"><span class="s-dot"></span>${this.esc(lg.result_status)}</span></td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  // =========================================================================
  // 8. 雙層級旅客行前乾貨 PDF 與 VIP 多日互動隨身手冊
  // =========================================================================
  guessDestCode(text = "") {
    const s = String(text || "");
    if (s.includes("名古屋") && (s.includes("新千歲") || s.includes("北海道") || s.includes("札幌"))) return "NGO_CTS";
    if (s.includes("名古屋") || s.includes("昇龍道") || s.includes("合掌村")) return "NGO";
    if (s.includes("北海道") || s.includes("新千歲") || s.includes("札幌") || s.includes("函館")) return "CTS";
    if (s.includes("九州") || s.includes("福岡") || s.includes("由布院") || s.includes("別府")) return "FUK";
    if (s.includes("東北") || s.includes("仙台") || s.includes("奧入瀨") || s.includes("青森") || s.includes("銀山")) return "SDJ";
    if (s.includes("東京") || s.includes("成田") || s.includes("羽田") || s.includes("河口湖")) return "TYO";
    if (s.includes("大阪") || s.includes("關西") || s.includes("京都") || s.includes("神戶")) return "KIX";
    if (s.includes("峴港") || s.includes("富國島") || s.includes("越南")) return "DAD";
    return "NGO";
  },

  async loadTravelGuides() {
    const tier = document.getElementById("gdeFilterTier")?.value || "ALL";
    const q = (document.getElementById("gdeFilterQ")?.value || "").trim();
    const params = new URLSearchParams({ tier, q });
    const data = await this.api(`/api/travel-guides?${params.toString()}`);
    this.state.travelGuides = data.items || [];
    if (data.destinations?.length) {
      this.state.guideDestinations = data.destinations;
    }
    const gdeBadge = document.getElementById("navCntGuides");
    if (gdeBadge && tier === "ALL" && !q) {
      gdeBadge.textContent = this.state.travelGuides.length;
    }
    this.renderTravelGuides();
  },

  populateGuideOrderAndTargets() {
    const ordSel = document.getElementById("gdeLiteOrderSelect");
    if (ordSel) {
      const opts = (this.state.retailOrders || [])
        .map(
          (r) =>
            `<option value="${r.id}">${this.esc(r.order_no)}｜${this.esc(r.customer_name)} — ${this.esc(r.item_title)}</option>`
        )
        .join("");
      ordSel.innerHTML = `<option value="">— 直接手動輸入或選取散客訂單帶入 —</option>${opts}`;
    }
    const liteDate = document.getElementById("gdeLiteDate");
    if (liteDate && !liteDate.value) {
      const d = new Date();
      d.setDate(d.getDate() + 14);
      liteDate.value = d.toISOString().slice(0, 10);
    }
    this.populateVipGuideTargets();
  },

  onLiteDestChange() {
    const val = document.getElementById("gdeLiteDest")?.value || "NGO";
    const wrap = document.getElementById("gdeLiteCustomCityWrap");
    if (wrap) wrap.style.display = val === "CUSTOM" ? "flex" : "none";
  },

  onSelectLiteOrder(orderIdStr) {
    if (!orderIdStr) {
      document.getElementById("gdeLiteRtlId").value = "";
      document.getElementById("gdeLiteOrderRef").value = "";
      return;
    }
    const r = (this.state.retailOrders || []).find((x) => String(x.id) === String(orderIdStr));
    if (!r) return;
    document.getElementById("gdeLiteRtlId").value = r.id;
    document.getElementById("gdeLiteOrderRef").value = r.order_no;
    document.getElementById("gdeLiteCustomer").value = `${r.customer_name} 貴賓`;
    document.getElementById("gdeLiteFlight").value = r.item_title;
    document.getElementById("gdeLiteDest").value = this.guessDestCode(r.item_title + " " + (r.notes || ""));
    this.onLiteDestChange();
  },

  openQuickLiteGuideFromOrder(orderId) {
    this.switchSec("guides");
    const ordSel = document.getElementById("gdeLiteOrderSelect");
    if (ordSel) ordSel.value = String(orderId);
    this.onSelectLiteOrder(orderId);
    const card = document.getElementById("liteGuideGenCard");
    if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    this.notify("已自動帶入旅客姓名、單號與建議航點，確認後點擊按鈕即可 10 秒產出乾貨指南。");
  },

  async submitCreateLiteGuide(e) {
    e.preventDefault();
    const destVal = document.getElementById("gdeLiteDest").value;
    const customCity = document.getElementById("gdeLiteCustomCity").value.trim();
    const rtlId = document.getElementById("gdeLiteRtlId").value;
    const payload = {
      guide_tier: "LITE_PDF",
      dest_code: destVal,
      custom_city: destVal === "CUSTOM" ? customCity : "",
      customer_name: document.getElementById("gdeLiteCustomer").value.trim(),
      departure_date: document.getElementById("gdeLiteDate").value,
      flight_or_route: document.getElementById("gdeLiteFlight").value.trim(),
      linked_order_ref: document.getElementById("gdeLiteOrderRef").value.trim(),
      retail_order_id: rtlId ? Number(rtlId) : null,
    };
    const res = await this.api("/api/travel-guides", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    this.notify(`已產出第一層級航點乾貨指南：${res.item.guide_code}`);
    await Promise.all([this.loadTravelGuides(), this.loadOverview()]);
    window.open(res.item.share_url, "_blank", "noopener");
  },

  populateVipGuideTargets() {
    const src = document.getElementById("gdeVipSourceType")?.value || "PRESET_17D";
    const wrap = document.getElementById("gdeVipTargetWrap");
    const sel = document.getElementById("gdeVipTargetId");
    if (!wrap || !sel) return;

    if (src === "GROUP_TOUR") {
      wrap.style.display = "flex";
      sel.innerHTML = (this.state.tours || [])
        .map((t) => `<option value="${t.id}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`)
        .join("");
      this.onVipTargetChange();
    } else if (src === "ITINERARY") {
      wrap.style.display = "flex";
      sel.innerHTML = (this.state.itineraries || [])
        .map((it) => `<option value="${it.id}">${this.esc(it.code)}｜${this.esc(it.title)}</option>`)
        .join("");
      this.onVipTargetChange();
    } else {
      wrap.style.display = "none";
      if (src === "PRESET_17D") {
        document.getElementById("gdeVipDate").value = "2026-12-07";
      } else if (src === "PRESET_KYUSHU") {
        const d = new Date();
        d.setDate(d.getDate() + 18);
        document.getElementById("gdeVipDate").value = d.toISOString().slice(0, 10);
      }
    }
  },

  onVipTargetChange() {
    const src = document.getElementById("gdeVipSourceType")?.value;
    const tid = Number(document.getElementById("gdeVipTargetId")?.value || 0);
    if (src === "GROUP_TOUR") {
      const t = (this.state.tours || []).find((x) => x.id === tid);
      if (t) {
        document.getElementById("gdeVipDate").value = t.departure_date || "";
        document.getElementById("gdeVipTitle").value = `${t.tour_name}｜專屬隨身手冊`;
      }
    } else if (src === "ITINERARY") {
      const it = (this.state.itineraries || []).find((x) => x.id === tid);
      if (it) {
        document.getElementById("gdeVipTitle").value = `${it.title}｜專屬客製隨身手冊`;
      }
    }
  },

  async quickCreateVipFromItinerary(itnId) {
    const it = (this.state.itineraries || []).find((x) => x.id === itnId);
    if (!it) return;
    this.switchSec("guides");
    document.getElementById("gdeVipSourceType").value = "ITINERARY";
    this.populateVipGuideTargets();
    document.getElementById("gdeVipTargetId").value = String(itnId);
    this.onVipTargetChange();
    if (!document.getElementById("gdeVipCustomer").value) {
      document.getElementById("gdeVipCustomer").value = "富元小包團貴賓";
    }
    const card = document.getElementById("vipGuideGenCard");
    if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    this.notify(`已帶入精選行程「${it.title}」，填寫專屬貴賓名稱即可產出 VIP 隨身手冊。`);
  },

  async quickCreateVipFromTour(tourId) {
    const t = (this.state.tours || []).find((x) => x.id === tourId);
    if (!t) return;
    this.switchSec("guides");
    document.getElementById("gdeVipSourceType").value = "GROUP_TOUR";
    this.populateVipGuideTargets();
    document.getElementById("gdeVipTargetId").value = String(tourId);
    this.onVipTargetChange();
    document.getElementById("gdeVipCustomer").value = `${t.tour_code} 全體團員貴賓`;
    const card = document.getElementById("vipGuideGenCard");
    if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    this.notify(`已帶入開團梯次「${t.tour_code}」，點擊產出即可建立全團隨身手冊連結。`);
  },

  async submitCreateVipGuide(e) {
    e.preventDefault();
    const src = document.getElementById("gdeVipSourceType").value;
    const tid = Number(document.getElementById("gdeVipTargetId")?.value || 0);
    const payload = {
      guide_tier: "VIP_WEB",
      customer_name: document.getElementById("gdeVipCustomer").value.trim(),
      departure_date: document.getElementById("gdeVipDate").value.trim(),
      title: document.getElementById("gdeVipTitle").value.trim(),
    };
    if (src === "GROUP_TOUR") {
      payload.tour_id = tid;
    } else if (src === "ITINERARY") {
      payload.itinerary_id = tid;
    } else if (src === "PRESET_KYUSHU") {
      payload.preset_key = "KYUSHU_5D";
    } else {
      payload.preset_key = "NAGOYA_HOKKAIDO_17D";
    }
    const res = await this.api("/api/travel-guides", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    this.notify(`已產出 VIP 高熵加密隨身手冊：${res.item.guide_code}`);
    await Promise.all([this.loadTravelGuides(), this.loadOverview()]);
    window.open(res.item.share_url, "_blank", "noopener");
  },

  renderTravelGuides() {
    const tbody = document.getElementById("admGuidesBody");
    if (!tbody) return;
    const list = this.state.travelGuides || [];
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:1.3rem; color:var(--ad-muted);">目前尚無符合條件之旅客手冊紀錄。</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map((g) => {
        const isVip = g.guide_tier === "VIP_WEB";
        const active = Number(g.is_active) === 1;
        const tierBadge = isVip
          ? `<span class="status-text s-green"><span class="s-dot"></span>第二層級：VIP 多日互動隨身手冊</span>`
          : `<span class="status-text s-amber"><span class="s-dot"></span>第一層級：2–3 頁航點乾貨 PDF</span>`;

        return `
        <tr>
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(g.guide_code)}</div>
            <div style="margin-top:0.2rem;">${tierBadge}</div>
          </td>
          <td style="max-width:290px;">
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(g.title)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(g.flight_or_route || g.dest_code)} · 出發：${this.esc(g.departure_date || "近期")}</div>
          </td>
          <td>
            <div style="font-weight:700;">${this.esc(g.customer_name || "富元貴賓")}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">關聯單號：${this.esc(g.linked_order_ref || "獨立建立")}</div>
          </td>
          <td style="max-width:220px;">
            <code style="font-size:0.76rem; word-break:break-all; color:${active ? "var(--ad-navy)" : "var(--ad-muted)"};">${this.esc(g.share_url)}</code>
            <div style="font-size:0.76rem; color:var(--ad-muted); margin-top:0.15rem;">累積開啟：${Number(g.view_count || 0)} 次</div>
          </td>
          <td style="white-space:nowrap;">
            <div class="pub-switch ${active ? "on" : ""}" onclick="ADM.toggleGuideActive(${g.id}, ${active ? 0 : 1})">
              <div class="pub-track"><div class="pub-knob"></div></div>
              <span>${active ? "連結啟用中" : "已停用 (404)"}</span>
            </div>
          </td>
          <td>
            <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
              ${
                active
                  ? `<a href="${this.esc(g.share_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm ${isVip ? "btn-navy" : "btn-terra"}">${isVip ? "開啟 VIP 手冊" : "開啟／列印 PDF"}</a>`
                  : `<button type="button" class="btn btn-sm" disabled style="opacity:0.55; cursor:not-allowed;">連結已停用</button>`
              }
              <button type="button" class="btn btn-sm" onclick="ADM.copyGuideShareLink('${this.esc(g.share_url)}')">複製 LINE 連結</button>
              <button type="button" class="btn btn-sm" onclick="ADM.regenerateGuideToken(${g.id})">換發通行碼</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  copyGuideShareLink(relPath) {
    const fullUrl = window.location.origin + relPath;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(fullUrl)
        .then(() => {
          this.notify("已複製手冊加密分享網址，可直接貼給客人官方 LINE。");
        })
        .catch(() => {
          this.copyTextToClipboard(fullUrl, "已複製手冊加密分享網址，可直接貼給客人官方 LINE。");
        });
    } else {
      this.copyTextToClipboard(fullUrl, "已複製手冊加密分享網址，可直接貼給客人官方 LINE。");
    }
  },

  async toggleGuideActive(id, newActive) {
    await this.api(`/api/travel-guides/${id}/toggle-active`, {
      method: "PUT",
      body: JSON.stringify({ is_active: Boolean(newActive) }),
    });
    this.notify(newActive ? "已重新啟用此份手冊公開連結。" : "已停用此份手冊連結，外部開啟將立即回傳 404。");
    await this.loadTravelGuides();
    if (this.isAdmin()) await this.loadAuditLogs();
  },

  async regenerateGuideToken(id) {
    const res = await this.api(`/api/travel-guides/${id}/regenerate-token`, {
      method: "POST",
      body: "{}",
    });
    this.notify(`已換發全新加密通行碼（舊連結已失效）：${res.share_url}`);
    await this.loadTravelGuides();
    if (this.isAdmin()) await this.loadAuditLogs();
  },

  // =========================================================================
  // 10. V4 團控三大死線警示、分房護照檢核、線上電子契約、單團預決算損益單
  // =========================================================================
  renderDeadlineAlertsBanner(elId, alerts) {
    const box = document.getElementById(elId);
    if (!box) return;
    if (!alerts || !alerts.length) {
      box.style.display = "none";
      box.innerHTML = "";
      return;
    }
    box.style.display = "block";
    const pills = alerts
      .map((a) => {
        const dTxt = a.days_left < 0 ? `已逾期 ${Math.abs(a.days_left)} 天` : a.days_left === 0 ? "今日到期" : `剩餘 ${a.days_left} 天`;
        return `<span class="dl-pill urgent" style="cursor:pointer;" onclick="ADM.goStage('recruiting'); ADM.selectTour(${a.tour_id});">
          [${this.esc(a.tour_code)}] ${this.esc(a.label)}：${this.esc(a.date)}（${dTxt}・尚未勾選完成）
        </span>`;
      })
      .join("");
    box.innerHTML = `
      <div class="deadline-alert-title">團控作業死線 7 日內倒數與逾期提醒（共 ${alerts.length} 項待辦未勾選，點擊可直接跳轉該梯次處理）</div>
      <div class="deadline-alert-list">${pills}</div>
    `;
  },

  async toggleTourDeadlineDone(tourId, key, isDone) {
    const t = (this.state.tours || []).find((x) => x.id === tourId);
    if (!t) return;
    const payload = {
      ticket_deadline: t.ticket_deadline || "",
      ticket_done: key === "ticket" ? isDone : Boolean(t.ticket_done),
      hotel_cancel_deadline: t.hotel_cancel_deadline || "",
      hotel_done: key === "hotel" ? isDone : Boolean(t.hotel_done),
      confirm_notice_deadline: t.confirm_notice_deadline || "",
      confirm_notice_done: key === "notice" ? isDone : Boolean(t.confirm_notice_done),
    };
    await this.api(`/api/group-tours/${tourId}/deadlines`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    this.notify("已更新團控作業死線完成狀態。");
    await Promise.all([this.loadGroupTours(), this.loadOverview()]);
  },

  async uploadItineraryCover(fileInput) {
    const file = fileInput?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await this.api("/api/itineraries/upload-image", {
          method: "POST",
          body: JSON.stringify({ filename: file.name, image_base64: String(reader.result || "") }),
        });
        document.getElementById("itnCoverUrl").value = res.url;
        this.notify(`已上傳實景封面照片：${res.url}`);
      } catch (err) {
        this.notify(err.message);
      } finally {
        fileInput.value = "";
      }
    };
    reader.readAsDataURL(file);
  },

  // --- 公會／企業／家族獨立包團線上詢價專匣 ---
  async loadCustomInquiries() {
    const data = await this.api("/api/custom-inquiries");
    this.state.customInquiries = data.items || [];
    this.renderCustomInquiries();
  },

  renderCustomInquiries() {
    const tbody = document.getElementById("admCustomInqBody");
    if (!tbody) return;
    const list = this.state.customInquiries || [];
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:1.1rem; color:var(--ad-muted);">目前尚無獨立包團線上詢價紀錄。</td></tr>`;
      return;
    }
    const stOpts = ["待聯繫報價", "已寄送 A/B 提案單", "已成團轉入招攬梯次", "暫緩結案"];
    tbody.innerHTML = list
      .map(
        (q) => `
        <tr>
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(q.inquiry_no)}</div>
            <div style="font-size:0.76rem; color:var(--ad-muted);">${this.esc(q.created_at)}</div>
          </td>
          <td>
            <div style="font-weight:700;">${this.esc(q.org_or_family_name)}</div>
            <div style="font-size:0.8rem; color:var(--ad-muted);">窗口：${this.esc(q.contact_name)} · ${this.esc(q.phone)}</div>
          </td>
          <td>
            <div style="font-weight:600;">預計 ${q.est_pax} 人 · ${this.esc(q.target_region)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">希望檔期：${this.esc(q.preferred_month)}${q.need_briefing ? " · 需 A/B 雙案簡報" : ""}</div>
          </td>
          <td>${this.esc(q.budget_per_pax)}</td>
          <td style="max-width:250px; font-size:0.82rem; color:var(--ad-terra);">${this.esc(q.notes || "無特殊備註")}</td>
          <td>
            <select class="ctrl" style="padding:0.24rem 0.5rem; font-size:0.82rem;" onchange="ADM.updateCustomInquiryStatus(${q.id}, this.value)">
              ${stOpts.map((st) => `<option value="${st}" ${q.status === st ? "selected" : ""}>${st}</option>`).join("")}
            </select>
          </td>
        </tr>`
      )
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async updateCustomInquiryStatus(id, status) {
    await this.api(`/api/custom-inquiries/${id}`, {
      method: "PUT",
      body: JSON.stringify({ status }),
    });
    this.notify(`包團詢價單進度已更新為：${status}`);
    await Promise.all([this.loadCustomInquiries(), this.loadOverview()]);
  },

  // --- 線上電子旅遊定型化契約 (/contract/<token>) ---
  async loadTourContracts() {
    const data = await this.api("/api/tour-contracts");
    this.state.tourContracts = data.items || [];
    if (this.state.selectedTourId && this.state.tourOrders.length) {
      await this.loadTourOrders(this.state.selectedTourId);
    }
  },

  renderOrderContractAction(order) {
    const ctr = (this.state.tourContracts || []).find((c) => Number(c.order_id) === Number(order.id));
    if (!ctr) {
      return `<button type="button" class="btn btn-sm btn-navy" onclick="ADM.openOrCreateContract(${order.id})">產生電子契約</button>`;
    }
    const signed = ctr.status === "已完成簽署" || ctr.has_signature;
    return `
      <a href="${this.esc(ctr.share_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm ${signed ? "btn-green" : "btn-navy"}">
        ${signed ? "契約已簽署" : "開啟待簽契約"}
      </a>
      <button type="button" class="btn btn-sm" onclick="ADM.copyContractUrl('${this.esc(ctr.share_url)}')">複製契約連結</button>
    `;
  },

  async openOrCreateContract(orderId) {
    const existing = (this.state.tourContracts || []).find((c) => Number(c.order_id) === Number(orderId));
    if (existing) {
      window.open(existing.share_url, "_blank", "noopener");
      return;
    }
    const res = await this.api("/api/tour-contracts", {
      method: "POST",
      body: JSON.stringify({ order_id: orderId, tour_id: this.state.selectedTourId }),
    });
    this.notify(`已產生高熵加密線上旅遊契約：${res.item.contract_no}`);
    await this.loadTourContracts();
    window.open(res.item.share_url, "_blank", "noopener");
  },

  copyContractUrl(relUrl) {
    const full = window.location.origin + relUrl;
    this.copyTextToClipboard(full, "已複製線上電子旅遊契約連結，可直接貼至官方 LINE 請旅客簽署。");
  },

  // --- 標準逐人分房表（Rooming List）＋ 護照回程日半年效期自動檢核 ---
  async openRoomingModal(tourId = null) {
    const tid = tourId || this.state.selectedTourId;
    if (!tid) {
      this.notify("請先選擇一筆開團梯次。");
      return;
    }
    this.state.selectedTourId = tid;
    this.resetRoomingForm();
    await this.loadRoomingPassengers(tid);
    this.openModal("roomingModal");
  },

  async loadRoomingPassengers(tid) {
    const data = await this.api(`/api/group-tours/${tid}/passengers?reveal=1`);
    this.state.roomingTour = data.tour;
    this.state.roomingPassengers = data.items || [];
    this.state.roomingSummary = data.summary || {};
    this.renderRoomingPassengers();
  },

  renderRoomingPassengers() {
    const t = this.state.roomingTour;
    const s = this.state.roomingSummary || {};
    if (!t) return;
    document.getElementById("rmModalTitle").textContent =
      `【${t.tour_code}】${t.tour_name} — 逐人分房表與護照效期檢核（回程日：${t.return_date}）`;
    document.getElementById("rmSummaryBar").innerHTML = `
      已登錄團員：<strong>${s.total_passengers || 0} 位</strong> ｜
      分配房間數：<strong>${s.rooms_count || 0} 間</strong> ｜
      護照效期距回程不足 180 天預警：<strong style="color:${(s.expiry_alert_count || 0) > 0 ? "var(--ad-red)" : "var(--ad-green)"};">${s.expiry_alert_count || 0} 位</strong> ｜
      契約勾選同意側拍公開分享：<strong>${s.photo_consent_count || 0} 位</strong>（未勾選者照片將自動鎖定僅供本團私密相簿留念）
    `;

    const tbody = document.getElementById("rmPassengersBody");
    const list = this.state.roomingPassengers || [];
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:1.2rem; color:var(--ad-muted);">尚無逐人分房明細，請於上方表單新增團員中英文姓名、護照效期與房號。</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map((p) => {
        const warn = p.expiry_level !== "ok";
        const consent = Number(p.photo_consent) === 1;
        return `
        <tr style="${warn ? "background:#FEF2F2;" : ""}">
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(p.room_code)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(p.room_type)}</div>
          </td>
          <td>
            <div style="font-weight:700;">${this.esc(p.chinese_name)}</div>
            <div style="font-size:0.76rem; color:var(--ad-muted);">性別：${this.esc(p.gender)}</div>
          </td>
          <td style="font-family:monospace; font-weight:700; font-size:0.9rem; color:var(--ad-navy-dark);">
            ${this.esc(p.airline_full_name || `${p.passport_last_name}/${p.passport_first_name}`)}
          </td>
          <td>
            <div>生日：${this.esc(p.birth_date || "—")}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">護照：${this.esc(p.passport_no || p.passport_no_masked || "待補")}</div>
          </td>
          <td>
            <div style="font-weight:700;">${this.esc(p.passport_expiry || "尚未填寫")}</div>
            <span class="status-text ${warn ? "s-red" : "s-green"}"><span class="s-dot"></span>${this.esc(p.expiry_label)}</span>
          </td>
          <td style="font-size:0.82rem; color:var(--ad-terra);">${this.esc(p.dietary_note)}</td>
          <td>
            <span class="status-text ${consent ? "s-green" : "s-muted"}"><span class="s-dot"></span>${consent ? "已授權公開" : "僅私密留念"}</span>
          </td>
          <td class="no-print">
            <div style="display:flex; gap:0.3rem;">
              <button type="button" class="btn btn-sm" onclick="ADM.editRoomingPassenger(${p.id})">編輯</button>
              <button type="button" class="btn btn-sm btn-danger-text" onclick="ADM.deleteRoomingPassenger(${p.id})">刪除</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  resetRoomingForm() {
    document.getElementById("rmPaxId").value = "";
    document.getElementById("rmCname").value = "";
    document.getElementById("rmLname").value = "";
    document.getElementById("rmFname").value = "";
    document.getElementById("rmGender").value = "M";
    document.getElementById("rmDob").value = "";
    document.getElementById("rmPpNo").value = "";
    document.getElementById("rmPpExp").value = "";
    document.getElementById("rmRoomCode").value = "Room 01";
    document.getElementById("rmRoomType").value = "洋室雙床房 (Twin)";
    document.getElementById("rmDiet").value = "無特殊禁忌";
    document.getElementById("rmPhotoConsent").checked = false;
    document.getElementById("rmFormHeading").textContent =
      "新增團員護照英文拼音與房號分配（英文姓氏與名字自動轉大寫，護照號碼以 ENCv1 加密儲存）";
  },

  editRoomingPassenger(pid) {
    const p = (this.state.roomingPassengers || []).find((x) => x.id === pid);
    if (!p) return;
    document.getElementById("rmPaxId").value = p.id;
    document.getElementById("rmCname").value = p.chinese_name;
    document.getElementById("rmLname").value = p.passport_last_name;
    document.getElementById("rmFname").value = p.passport_first_name;
    document.getElementById("rmGender").value = p.gender || "M";
    document.getElementById("rmDob").value = p.birth_date || "";
    document.getElementById("rmPpNo").value = p.passport_no || "";
    document.getElementById("rmPpExp").value = p.passport_expiry || "";
    document.getElementById("rmRoomCode").value = p.room_code || "Room 01";
    document.getElementById("rmRoomType").value = p.room_type || "洋室雙床房 (Twin)";
    document.getElementById("rmDiet").value = p.dietary_note || "無特殊禁忌";
    document.getElementById("rmPhotoConsent").checked = Number(p.photo_consent) === 1;
    document.getElementById("rmFormHeading").textContent = `編輯團員分房與護照資料：${p.chinese_name}`;
  },

  async saveRoomingPassenger(e) {
    e.preventDefault();
    const pid = document.getElementById("rmPaxId").value;
    const payload = {
      chinese_name: document.getElementById("rmCname").value.trim(),
      passport_last_name: document.getElementById("rmLname").value.trim().toUpperCase(),
      passport_first_name: document.getElementById("rmFname").value.trim().toUpperCase(),
      gender: document.getElementById("rmGender").value,
      birth_date: document.getElementById("rmDob").value,
      passport_no: document.getElementById("rmPpNo").value.trim().toUpperCase(),
      passport_expiry: document.getElementById("rmPpExp").value,
      room_code: document.getElementById("rmRoomCode").value.trim() || "Room 01",
      room_type: document.getElementById("rmRoomType").value,
      dietary_note: document.getElementById("rmDiet").value.trim(),
      photo_consent: document.getElementById("rmPhotoConsent").checked,
    };
    if (pid) {
      await this.api(`/api/tour-passengers/${pid}`, { method: "PUT", body: JSON.stringify(payload) });
      this.notify("已更新團員分房與護照檢核資料。");
    } else {
      await this.api(`/api/group-tours/${this.state.selectedTourId}/passengers`, { method: "POST", body: JSON.stringify(payload) });
      this.notify("已新增團員至分房與護照檢核表。");
    }
    this.resetRoomingForm();
    await this.loadRoomingPassengers(this.state.selectedTourId);
  },

  async deleteRoomingPassenger(pid) {
    if (!confirm("確定刪除此筆團員分房紀錄嗎？")) return;
    await this.api(`/api/tour-passengers/${pid}`, { method: "DELETE" });
    await this.loadRoomingPassengers(this.state.selectedTourId);
  },

  exportAirlineCsv() {
    if (!this.state.selectedTourId) return;
    window.location.href = `/api/group-tours/${this.state.selectedTourId}/export-airline-csv`;
  },

  exportRoomingCsv() {
    if (!this.state.selectedTourId) return;
    window.location.href = `/api/group-tours/${this.state.selectedTourId}/export-rooming-csv`;
  },

  // --- 單團預決算結團損益單 (Budget vs Actual Settlement Sheet) ---
  openSelectedTourSettlement() {
    const t = (this.state.tours || []).find((x) => x.id === this.state.selectedTourId);
    if (t) this.openTourSettlement(t.tour_code);
  },

  async openTourSettlement(tourCode) {
    const data = await this.api(`/api/tour-settlement/${encodeURIComponent(tourCode)}`);
    this.state.settlementSheet = data.sheet;
    this.renderSettlementModal();
    this.openModal("settlementModal");
  },

  renderSettlementModal() {
    const s = this.state.settlementSheet;
    if (!s) return;
    document.getElementById("stModalTitle").textContent =
      `單團預決算結團損益單 — 【${s.tour_code}】${s.title}`;
    const b = s.estimated || {};
    const a = s.actual || {};
    const v = s.variance || {};
    const isHist = s.source_kind === "historical_tour";
    const actMarginPct = a.revenue_collected > 0 && a.gross_profit !== null
      ? ((a.gross_profit / a.revenue_collected) * 100).toFixed(1)
      : "0.0";
    const lockBadge = s.settlement_locked
      ? `<span class="status-text s-green"><span class="s-dot"></span>已結團鎖帳（${this.esc(s.settlement_locked_by || "系統")} ${this.esc(s.settlement_locked_at || "")}）</span>`
      : `<span class="status-text s-amber"><span class="s-dot"></span>帳務開放登錄對帳中（尚未結團鎖帳）</span>`;

    const lockControls = !isHist
      ? `<div class="no-print" style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap; margin-top:0.85rem; padding-top:0.85rem; border-top:1px solid var(--ad-line);">
          <input type="text" id="stNoteInput" class="ctrl" style="flex:1;" placeholder="結團對帳備註（如：日本飯店日圓退佣已全數折算台幣核對無誤）" value="${this.esc(s.settlement_note || "")}" />
          ${
            s.settlement_locked
              ? (this.isAdmin() ? `<button type="button" class="btn btn-danger-text" onclick="ADM.toggleSettlementLock('${this.esc(s.tour_code)}', false)">解除結團鎖帳（限管理員）</button>` : "")
              : `<button type="button" class="btn btn-navy" onclick="ADM.toggleSettlementLock('${this.esc(s.tour_code)}', true)">確認無誤・執行一鍵結團鎖帳</button>`
          }
        </div>`
      : "";

    const profitHtml = s.masked_profit
      ? `<div style="padding:0.75rem; background:#FAF8F4; border:1px solid var(--ad-line); border-radius:4px; color:var(--ad-muted); font-size:0.85rem;">單團實得淨毛利與毛利率依五角色權限規定僅對管理員 (admin) 顯示；一般角色可核對上方團費收款與各項直接成本明細。</div>`
      : `<div class="settle-grid">
          <div class="metric-box">
            <div class="metric-label">預估單團總毛利（預算基準）</div>
            <div class="metric-val">${this.fmt(b.gross_profit)}</div>
            <div class="metric-note">預估團費 ${this.fmt(b.revenue)} − 成本 ${this.fmt(b.total_cost)} ＋ 退佣 ${this.fmt(b.rebate_twd)}</div>
          </div>
          <div class="metric-box profit-focus">
            <div class="metric-label">實際結算實得淨毛利（毛利率 ${actMarginPct}%）</div>
            <div class="metric-val">${this.fmt(a.gross_profit)}</div>
            <div class="metric-note">實收團費 ${this.fmt(a.revenue_collected)} − 實支成本 ${this.fmt(a.total_cost)} ＋ 實收退佣 ${this.fmt(a.rebate_twd)}</div>
          </div>
          <div class="metric-box primary-focus">
            <div class="metric-label">預決算毛利差額 (實際 − 預估)</div>
            <div class="metric-val" style="color:${(v.profit_diff || 0) >= 0 ? "var(--ad-green)" : "var(--ad-red)"};">${(v.profit_diff || 0) >= 0 ? "+" : ""}${this.fmt(v.profit_diff)}</div>
            <div class="metric-note">成本差額 ${(v.cost_diff || 0) >= 0 ? "+" : ""}${this.fmt(v.cost_diff)}（負數代表實際比預算省）</div>
          </div>
        </div>`;

    const entriesRows = (s.ledger_entries || [])
      .map(
        (e) => `
        <tr>
          <td>${this.esc(e.entry_date)}</td>
          <td>${this.esc(e.category)}</td>
          <td>${this.esc(e.title)}</td>
          <td class="num">${e.currency === "JPY" ? `JPY ${Number(e.original_amount).toLocaleString()} (匯率 ${e.exchange_rate})` : "TWD"}</td>
          <td class="num" style="font-weight:700; color:${e.entry_type === "INCOME" ? "var(--ad-green)" : "var(--ad-navy-dark)"};">${e.entry_type === "INCOME" ? "+" : "-"}${this.fmt(e.amount_twd)}</td>
        </tr>`
      )
      .join("");

    document.getElementById("settlementModalBody").innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.6rem; margin-bottom:0.9rem; padding-bottom:0.7rem; border-bottom:2px solid var(--ad-navy);">
        <div>
          <div style="font-size:1.1rem; font-weight:700; color:var(--ad-navy-dark);">團號：${this.esc(s.tour_code)} ｜ ${this.esc(s.title)}</div>
          <div style="font-size:0.84rem; color:var(--ad-muted);">出發期間：${this.esc(s.departure_date)} 至 ${this.esc(s.return_date || s.departure_date)} ｜ 隨團領隊：${this.esc(s.guide_name)} ｜ 結算人數：${s.pax_count} 人</div>
        </div>
        <div>${lockBadge}</div>
      </div>

      ${profitHtml}

      <div class="table-scroll" style="margin-bottom:0.9rem;">
        <table class="data-table">
          <thead>
            <tr>
              <th>收支對照項目</th>
              <th class="num">出團前預算金額</th>
              <th class="num">實際入帳／支出金額</th>
              <th class="num">差額說明</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>團費營業收入</strong>（報名表已收訂尾款 ${this.fmt(a.orders_paid)} ／ 分錄團費收款 ${this.fmt(a.ledger_tour_income)}）</td>
              <td class="num">${this.fmt(b.revenue)}</td>
              <td class="num" style="font-weight:700;">${this.fmt(a.revenue_collected)}</td>
              <td class="num">${v.revenue_diff >= 0 ? "+" : ""}${this.fmt(v.revenue_diff)}</td>
            </tr>
            <tr>
              <td><strong>直接團控成本合計</strong>（機票 ${this.fmt(a.flight_cost)} · 地接住宿餐食 ${this.fmt(a.land_cost)} · 巴士接駁 ${this.fmt(a.bus_cost)} · 保險 ${this.fmt(a.insurance_cost)}）</td>
              <td class="num">${this.fmt(b.total_cost)}</td>
              <td class="num" style="font-weight:700;">${this.fmt(a.total_cost)}</td>
              <td class="num">${v.cost_diff >= 0 ? "+" : ""}${this.fmt(v.cost_diff)}</td>
            </tr>
            <tr>
              <td><strong>後端退佣與日本當地回扣折合台幣</strong>${a.rebate_jpy > 0 ? `（含日圓退水 JPY ${Number(a.rebate_jpy).toLocaleString()}）` : ""}</td>
              <td class="num">${this.fmt(b.rebate_twd)}</td>
              <td class="num" style="font-weight:700; color:var(--ad-green);">${this.fmt(a.rebate_twd)}</td>
              <td class="num">${(v.rebate_diff || 0) >= 0 ? "+" : ""}${this.fmt(v.rebate_diff)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      ${
        entriesRows
          ? `<div style="font-weight:700; color:var(--ad-navy-dark); margin-bottom:0.4rem;">歸屬本團之會計收支與日圓退佣分錄明細</div>
             <div class="table-scroll"><table class="data-table"><thead><tr><th>入帳日</th><th>科目</th><th>摘要說明</th><th class="num">原幣與匯率</th><th class="num">折合新台幣</th></tr></thead><tbody>${entriesRows}</tbody></table></div>`
          : ""
      }
      ${lockControls}
    `;
  },

  async toggleSettlementLock(tourCode, wantLock) {
    const note = document.getElementById("stNoteInput")?.value.trim() || "";
    const res = await this.api(`/api/tour-settlement/${encodeURIComponent(tourCode)}/lock`, {
      method: "POST",
      body: JSON.stringify({ locked: wantLock, settlement_note: note }),
    });
    this.state.settlementSheet = res.sheet;
    this.renderSettlementModal();
    this.notify(wantLock ? `已完成團號 ${tourCode} 結團鎖帳。` : `已解除團號 ${tourCode} 結團鎖帳。`);
    await Promise.all([this.loadGroupTours(), ...(this.isAdmin() ? [this.loadAuditLogs()] : [])]);
  },

  // =========================================================================
  // 11. V4.5 完團本機 AI 自動篩片相簿與客製動態回憶短片管理 (NT$ 0 雲端成本)
  // =========================================================================
  async loadTourAlbums() {
    const data = await this.api("/api/tour-albums");
    this.state.tourAlbums = data.items || [];
    if (!this.state.selectedAlbumId && this.state.tourAlbums.length) {
      this.state.selectedAlbumId = this.state.tourAlbums[0].id;
    }
    this.renderTourAlbums();
    this.populateAlbumTourSelects();
    if (this.state.selectedAlbumId) {
      await this.selectAlbumForDetail(this.state.selectedAlbumId, false);
    }
  },

  populateAlbumTourSelects() {
    const tSel = document.getElementById("albTourSelect");
    if (tSel) {
      tSel.innerHTML = (this.state.tours || [])
        .map((t) => `<option value="${t.id}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`)
        .join("");
      this.onAlbTourChange();
    }
    const aSel = document.getElementById("albUploadTargetSelect");
    if (aSel) {
      aSel.innerHTML = (this.state.tourAlbums || [])
        .map(
          (a) =>
            `<option value="${a.id}" ${Number(a.id) === Number(this.state.selectedAlbumId) ? "selected" : ""}>${this.esc(a.album_code)}｜${this.esc(a.title)}</option>`
        )
        .join("");
    }
  },

  onAlbTourChange() {
    const tid = Number(document.getElementById("albTourSelect")?.value || 0);
    const t = (this.state.tours || []).find((x) => x.id === tid);
    if (!t) return;
    const gInp = document.getElementById("albGuideName");
    const tInp = document.getElementById("albTitleInput");
    if (gInp && !gInp.value) gInp.value = t.guide_name || "";
    if (tInp && !tInp.value) tInp.value = `${t.tour_name.replace(/^【.*?】/, "")}・完團專屬回憶相簿與動態短片`;
  },

  async submitCreateAlbum(e) {
    e.preventDefault();
    const tid = Number(document.getElementById("albTourSelect")?.value || 0);
    const res = await this.api("/api/tour-albums", {
      method: "POST",
      body: JSON.stringify({
        tour_id: tid || null,
        guide_name: document.getElementById("albGuideName").value.trim(),
        title: document.getElementById("albTitleInput").value.trim(),
        seed_sample_photos: document.getElementById("albSeedSample").checked,
      }),
    });
    this.state.selectedAlbumId = res.item.id;
    this.notify(`已建立完團回憶相簿 ${res.item.album_code}（邊際 AI 費用 NT$ 0）。`);
    await Promise.all([this.loadTourAlbums(), this.loadOverview()]);
  },

  renderTourAlbums() {
    const tbody = document.getElementById("admAlbumsBody");
    if (!tbody) return;
    const list = this.state.tourAlbums || [];
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:1.2rem; color:var(--ad-muted);">尚無完團回憶相簿，請於上方建立。</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map((a) => {
        const sel = Number(a.id) === Number(this.state.selectedAlbumId);
        const active = Number(a.is_active) === 1;
        return `
        <tr style="${sel ? "background:#EEF4FA;" : ""} cursor:pointer;" onclick="ADM.selectAlbumForDetail(${a.id})">
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(a.album_code)}</div>
            <div style="font-size:0.76rem; color:var(--ad-muted);">團號：${this.esc(a.tour_code)}</div>
          </td>
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(a.title)}</div>
            <div style="font-size:0.78rem; color:var(--ad-muted);">出發：${this.esc(a.departure_date)} · 導遊：${this.esc(a.guide_name)} · 分組數：${(a.groups || []).length} 組</div>
          </td>
          <td>
            <span class="status-text s-green"><span class="s-dot"></span>清晰入選 ${a.sharp_cnt || 0} 張</span>
            <span class="status-text s-amber" style="margin-left:0.4rem;"><span class="s-dot"></span>模糊剔除 ${a.blurry_cnt || 0} 張</span>
            <div style="font-size:0.76rem; color:var(--ad-muted); margin-top:0.15rem;">通過肖像授權可發社群：${a.social_safe_cnt || 0} 張</div>
          </td>
          <td style="max-width:210px;">
            <code style="font-size:0.76rem; word-break:break-all; color:${active ? "var(--ad-navy)" : "var(--ad-muted)"};">${this.esc(a.share_url)}</code>
            <div style="font-size:0.75rem; color:var(--ad-muted);">累積觀看：${a.view_count || 0} 次</div>
          </td>
          <td onclick="event.stopPropagation();">
            <div class="pub-switch ${active ? "on" : ""}" onclick="ADM.toggleAlbumActive(${a.id}, ${active ? 0 : 1})">
              <div class="pub-track"><div class="pub-knob"></div></div>
              <span>${active ? "啟用中" : "已停用 (404)"}</span>
            </div>
          </td>
          <td onclick="event.stopPropagation();">
            <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
              ${
                active
                  ? `<a href="${this.esc(a.share_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-navy">開啟回憶短片劇場</a>`
                  : `<button type="button" class="btn btn-sm" disabled>已停用</button>`
              }
              <button type="button" class="btn btn-sm" onclick="ADM.copyAlbumShareLink('${this.esc(a.share_url)}')">複製連結</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async selectAlbumForDetail(albumId, rerenderRows = true) {
    const aid = Number(albumId || 0);
    if (!aid) return;
    this.state.selectedAlbumId = aid;
    if (rerenderRows) this.renderTourAlbums();
    const sel = document.getElementById("albUploadTargetSelect");
    if (sel) sel.value = String(aid);
    const data = await this.api(`/api/tour-albums/${aid}/photos`);
    this.state.selectedAlbumObj = data.album;
    this.state.selectedAlbumPhotos = data.photos || [];
    this.renderSelectedAlbumPhotos();
  },

  renderSelectedAlbumPhotos() {
    const alb = this.state.selectedAlbumObj;
    const photos = this.state.selectedAlbumPhotos || [];
    const headEl = document.getElementById("admSelectedAlbumHeading");
    if (headEl && alb) {
      headEl.textContent = `【${alb.album_code}】${alb.title} — 本機 AI 清晰度篩片與肖像公開授權檢核（共 ${photos.length} 張）`;
    }
    const tbody = document.getElementById("admAlbumPhotosBody");
    if (!tbody) return;
    if (!photos.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:1.1rem; color:var(--ad-muted);">此相簿尚無照片紀錄。</td></tr>`;
      return;
    }
    tbody.innerHTML = photos
      .map((p) => {
        const blurry = Number(p.is_blurry) === 1;
        const safe = Number(p.social_safe) === 1 && !blurry;
        return `
        <tr style="${blurry ? "opacity:0.62; background:#F8FAFC;" : ""}">
          <td><img src="${this.esc(p.photo_url)}" alt="${this.esc(p.spot_caption)}" class="album-thumb" /></td>
          <td>
            <div style="font-weight:700; color:var(--ad-navy-dark);">Day ${p.day_num}｜${this.esc(p.spot_caption)}</div>
            <div style="font-size:0.76rem; color:var(--ad-muted);">拍攝時間：${this.esc(p.taken_at)}</div>
          </td>
          <td><span class="dl-pill">${this.esc(p.group_label)}</span></td>
          <td>
            <div style="font-weight:700;">清晰度 ${p.sharpness_score} 分</div>
            <span class="status-text ${blurry ? "s-red" : "s-green"}"><span class="s-dot"></span>${blurry ? "模糊手震（自動剔除不公開）" : "清晰入選動態短片"}</span>
          </td>
          <td>
            <span class="status-text ${safe ? "s-green" : "s-amber"}">
              <span class="s-dot"></span>${safe ? "空景或100%已授權公開" : "含未勾選公開授權團員・僅限本團私密相簿"}
            </span>
          </td>
          <td>
            ${
              blurry
                ? `<span style="font-size:0.78rem; color:var(--ad-muted);">模糊照不匯入</span>`
                : p.imported_to_social
                ? `<span class="status-text s-green"><span class="s-dot"></span>已匯入社群草稿庫</span>`
                : safe
                ? `<button type="button" class="btn btn-sm btn-terra" onclick="ADM.pushAlbumPhotoToSocial(${p.id})">一鍵匯入小編素材庫</button>`
                : `<button type="button" class="btn btn-sm" onclick="ADM.pushAlbumPhotoToSocial(${p.id})" title="點選實測法遵 403 攔截">禁止轉發公開社群 (鎖定)</button>`
            }
          </td>
        </tr>`;
      })
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async uploadBatchAlbumPhotos() {
    const aid = Number(document.getElementById("albUploadTargetSelect")?.value || this.state.selectedAlbumId || 0);
    const inp = document.getElementById("albBatchFiles");
    const files = Array.from(inp?.files || []);
    if (!aid || !files.length) {
      this.notify("請先選擇目標相簿並選取至少一張照片檔案。");
      return;
    }
    const group_key = document.getElementById("albUploadGroupKey").value;
    const encoded = await Promise.all(
      files.slice(0, 15).map(
        (f) =>
          new Promise((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve({ filename: f.name, data_base64: String(r.result || "") });
            r.readAsDataURL(f);
          })
      )
    );
    const res = await this.api(`/api/tour-albums/${aid}/upload-photos`, {
      method: "POST",
      body: JSON.stringify({ group_key, files: encoded }),
    });
    inp.value = "";
    this.notify(`本機 AI 篩片完成（引擎：${res.stats.engine}）：新增清晰 ${res.stats.added_sharp} 張，自動剔除模糊 ${res.stats.filtered_blurry} 張。`);
    await this.loadTourAlbums();
  },

  async scanLocalAlbumFolder(e) {
    e.preventDefault();
    const aid = Number(document.getElementById("albUploadTargetSelect")?.value || this.state.selectedAlbumId || 0);
    const folder_path = document.getElementById("albLocalFolderInput").value.trim();
    if (!aid || !folder_path) return;
    try {
      const res = await this.api(`/api/tour-albums/${aid}/scan-folder`, {
        method: "POST",
        body: JSON.stringify({ folder_path }),
      });
      this.notify(`資料夾掃描完成：共掃描 ${res.stats.total_scanned} 張，清晰入選 ${res.stats.added_sharp} 張，剔除模糊 ${res.stats.filtered_blurry} 張。`);
      await this.loadTourAlbums();
    } catch (err) {
      this.notify(err.message);
    }
  },

  async toggleAlbumActive(aid, newActive) {
    await this.api(`/api/tour-albums/${aid}/toggle-active`, {
      method: "PUT",
      body: JSON.stringify({ is_active: Boolean(newActive) }),
    });
    this.notify(newActive ? "已啟用完團回憶相簿連結。" : "已停用該本相簿連結，外部開啟立即回傳 404。");
    await this.loadTourAlbums();
  },

  async pushAlbumPhotoToSocial(photoId) {
    try {
      const res = await this.api(`/api/album-photos/${photoId}/push-to-social`, {
        method: "POST",
        body: "{}",
      });
      this.notify(res.message);
      await Promise.all([this.loadTourAlbums(), this.loadSocialPosts(), this.loadOverview()]);
    } catch (err) {
      this.notify(err.message);
      if (this.isAdmin()) await this.loadAuditLogs();
    }
  },

  copyAlbumShareLink(relPath) {
    const full = window.location.origin + relPath;
    this.copyTextToClipboard(full, "已複製完團回憶相簿與動態短片加密連結，可直接貼至官方 LINE 傳給團員。");
  },

  // =========================================================================
  // 12. V4 LINE 官方帳號 Webhook 雙向連動 PoC 實測台
  // =========================================================================
  async loadLinePocState() {
    const data = await this.api("/api/line-poc/state");
    this.state.linePocState = data;
    const custSel = document.getElementById("linePushCustSelect");
    if (custSel) {
      const prev = custSel.value;
      custSel.innerHTML = (data.customers || [])
        .map(
          (c) =>
            `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）${c.line_bound ? " · 已綁定LINE" : " · 尚未綁定"}</option>`
        )
        .join("");
      if (prev) custSel.value = prev;
    }
    const badge = document.getElementById("lineWebhookStatusBadge");
    if (badge && data.webhook_info) {
      badge.innerHTML = `<span class="s-dot"></span>Webhook /api/webhook/line 就緒（HMAC 簽章驗真：${data.webhook_info.has_channel_secret ? "已啟用正式金鑰" : "沙盒體驗模式"}）`;
    }
    this.renderLinePocPhone();
  },

  renderLinePocPhone() {
    const box = document.getElementById("linePhoneMsgBox");
    if (!box) return;
    const logs = this.state.linePocState?.logs || [];
    if (!logs.length) {
      box.innerHTML = `<div style="text-align:center; color:#1E293B; font-size:0.82rem; padding:1rem;">點擊下方情境按鈕或輸入訊息即可開始雙向實測。</div>`;
      return;
    }
    box.innerHTML = logs
      .map((l) => {
        const inbound = String(l.direction || "").toLowerCase() === "inbound";
        return `
        <div class="line-bubble-row ${inbound ? "inbound" : "outbound"}">
          <div class="line-bubble">${this.esc(l.content)}</div>
          <div class="line-bubble-meta">${this.esc(l.display_name)} · ${this.esc((l.created_at || "").slice(11, 16) || l.created_at)}</div>
        </div>`;
      })
      .join("");
    box.scrollTop = box.scrollHeight;
  },

  async submitSimulatedLineInbound(e) {
    e.preventDefault();
    const inp = document.getElementById("lineSimInput");
    const txt = inp.value.trim();
    if (!txt) return;
    inp.value = "";
    await this.quickSimulateLine(txt, "王淑惠（宜蘭鄉親）");
  },

  async quickSimulateLine(text, displayName) {
    const res = await this.api("/api/line-poc/simulate-inbound", {
      method: "POST",
      body: JSON.stringify({
        line_user_id: "U89f2c1a0fuyuan7788",
        display_name: displayName || "宜蘭鄉親",
        text,
      }),
    });
    const r = res.result || {};
    this.notify(
      r.bound_customer
        ? `LINE 自動比對成功：已綁定客戶「${r.bound_customer.name}」並自動回覆確認訊息。`
        : "已接收模擬客人 LINE 訊息並即時同步寫入後台社群收件匣。"
    );
    await Promise.all([this.loadLinePocState(), this.loadMessages(), this.loadCustomers(), this.loadOverview()]);
  },

  async pushLineTemplate(templateType) {
    const cid = Number(document.getElementById("linePushCustSelect")?.value || 0);
    const custom_text = document.getElementById("linePushCustomText")?.value.trim() || "";
    const res = await this.api("/api/line-poc/push", {
      method: "POST",
      body: JSON.stringify({
        template_type: templateType,
        customer_id: cid || null,
        custom_text,
      }),
    });
    this.notify(`已發送官方 LINE 通知（${res.pushed.delivery_mode}），左側顧客手機畫面已同步呈現。`);
    await Promise.all([this.loadLinePocState(), this.loadOverview()]);
  },

  // =========================================================================
  // 13. V5 固定六段式標準行程表 PDF ＆ 同業推薦行程對比表 (b2b-tour-finder)
  // =========================================================================
  parseFlightInputsToList() {
    const fOut = document.getElementById("itnFlightOut")?.value.trim() || "";
    const fBack = document.getElementById("itnFlightBack")?.value.trim() || "";
    if (!fOut && !fBack) return [];
    const parseOne = (segName, raw) => {
      if (!raw) {
        return {
          segment: segName,
          airline_flight: "[待確認／依實際團體機位核配]",
          schedule: "[起降時間待確認]",
          baggage: "託運行李 23kg × 1 件＋手提 7kg",
        };
      }
      const parts = raw.split(/[｜|]/);
      return {
        segment: segName,
        airline_flight: (parts[0] || raw).trim(),
        schedule: (parts[1] || "依航空公司實際班表確認").trim(),
        baggage: (parts[2] || "託運行李 23kg × 1 件＋手提 7kg").trim(),
      };
    };
    return [parseOne("去程", fOut), parseOne("回程", fBack)];
  },

  openStandardProposalPdf(refCode) {
    if (!refCode) return;
    window.open(`/proposal/${encodeURIComponent(refCode)}`, "_blank", "noopener");
  },

  toggleB2bFormDrawer() {
    const el = document.getElementById("b2bAddFormDrawer");
    if (!el) return;
    el.style.display = el.style.display === "none" ? "block" : "none";
  },

  async loadB2bComparisons() {
    const dest = document.getElementById("b2bDestFilter")?.value.trim() || "";
    const data = await this.api(`/api/b2b-comparisons?destination=${encodeURIComponent(dest)}`);
    this.state.b2bComparisons = data.items || [];
    this.renderB2bComparisons();
  },

  renderB2bComparisons() {
    const tbody = document.getElementById("admB2bBody");
    if (!tbody) return;
    const list = this.state.b2bComparisons || [];
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:1.1rem; color:var(--ad-muted);">尚無符合條件之同業比價紀錄，可點擊上方「登錄同業比價方案 (A/B/C)」新增。</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map(
        (b) => `
        <tr>
          <td>
            <span class="dl-pill" style="background:#EEF4FA; color:var(--ad-navy-dark); font-weight:700;">方案 ${this.esc(b.option_code)}</span>
            <div style="font-size:0.78rem; color:var(--ad-muted); margin-top:0.2rem;">${this.esc(b.destination)}</div>
          </td>
          <td style="font-weight:700; color:var(--ad-navy-dark);">${this.esc(b.wholesaler)}</td>
          <td style="max-width:240px;">
            <div style="font-weight:700;">${this.esc(b.tour_title)}</div>
            <div style="font-size:0.76rem; color:var(--ad-muted);">${this.esc(b.public_ref_note)}</div>
          </td>
          <td style="font-size:0.82rem;">${this.esc(b.days_flight_summary)}</td>
          <td class="num">
            <div style="font-size:0.78rem; color:var(--ad-terra); font-weight:700;">${this.esc(b.b2b_net_status)}</div>
            <div style="font-weight:700;">${this.esc(b.retail_price_label)}</div>
          </td>
          <td style="max-width:230px; font-size:0.82rem;">${this.esc(b.highlights_meals_hotel)}</td>
          <td><span class="status-text s-green"><span class="s-dot"></span>${this.esc(b.seat_status)}</span></td>
          <td>
            <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-navy" onclick="ADM.adoptB2bOption(${b.id})">選定此案轉草稿</button>
              <button type="button" class="btn btn-sm btn-danger-text" onclick="ADM.deleteB2bComparison(${b.id})">刪除</button>
            </div>
          </td>
        </tr>`
      )
      .join("");
    await this.loadCustomerTripNotes();
  },

  async loadCustomerTripNotes() {
    const custSel = document.getElementById("tpCustomerSelect");
    const tourSel = document.getElementById("tpTourSelect");
    if (custSel && this.state.customers) {
      const prevC = custSel.value;
      custSel.innerHTML = `<option value="">-- 請選擇客戶 --</option>` +
        this.state.customers.map((c) => `<option value="${c.id}">${this.esc(c.name)}（${this.esc(c.phone)}）</option>`).join("");
      if (prevC) custSel.value = prevC;
    }
    if (tourSel && this.state.tours) {
      const prevT = tourSel.value;
      tourSel.innerHTML = `<option value="">-- 請選擇開團／代開團梯次 --</option>` +
        this.state.tours.map((t) => `<option value="${this.esc(t.tour_code)}">${this.esc(t.tour_code)}｜${this.esc(t.tour_name)}</option>`).join("");
      if (prevT) tourSel.value = prevT;
    }
    const data = await this.api("/api/customer-trip-notes");
    this.state.tripNotes = data.items || [];
    const tbody = document.getElementById("admTripNotesBody");
    if (!tbody) return;
    tbody.innerHTML = this.state.tripNotes.map((n) => `
      <tr>
        <td>
          <div>${this.esc(n.recorded_at)}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.guide_name)}</div>
        </td>
        <td style="font-weight:700;">${this.esc(n.customer_name)}</td>
        <td>
          <div style="font-weight:600;">${this.esc(n.tour_code || "--")}</div>
          <div style="font-size:0.78rem; color:var(--ad-muted);">${this.esc(n.tour_name)}</div>
        </td>
        <td style="max-width:250px;">
          <div style="font-size:0.82rem; color:var(--ad-navy-dark); font-weight:600;">${this.esc(n.preference_tags || "一般")}</div>
          <div style="font-size:0.8rem;">飲食：${this.esc(n.dietary_note || "無")} ｜ 房型：${this.esc(n.room_note || "標準")}</div>
        </td>
        <td style="max-width:260px;">
          <div style="font-size:0.8rem; color:var(--ad-terra);">${this.esc(n.mobility_note || "行動自如")}</div>
          <div style="font-size:0.82rem;">${this.esc(n.trip_feedback)}</div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center; color:var(--ad-muted);">尚無出團偏好紀錄</td></tr>`;
  },

  onTripPrefCustomerChange(cid) {
    const c = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    if (!c) return;
    const dEl = document.getElementById("tpDietary");
    const mEl = document.getElementById("tpMobility");
    if (dEl && !dEl.value) dEl.value = c.dietary_notes || "";
    if (mEl && !mEl.value) mEl.value = c.mobility_notes || "";
  },

  async submitTripPreference(e) {
    e.preventDefault();
    const cid = document.getElementById("tpCustomerSelect").value;
    const tcode = document.getElementById("tpTourSelect").value;
    const cust = (this.state.customers || []).find((x) => String(x.id) === String(cid));
    const tour = (this.state.tours || []).find((x) => x.tour_code === tcode);
    if (!cust) {
      this.notify("請選擇客戶。");
      return;
    }
    await this.api("/api/customer-trip-notes", {
      method: "POST",
      body: JSON.stringify({
        customer_id: Number(cid),
        customer_name: cust.name,
        tour_code: tcode,
        tour_name: tour ? tour.tour_name : "",
        preference_tags: document.getElementById("tpTags").value.trim(),
        dietary_note: document.getElementById("tpDietary").value.trim(),
        room_note: document.getElementById("tpRoom").value.trim(),
        mobility_note: document.getElementById("tpMobility").value.trim(),
        trip_feedback: document.getElementById("tpFeedback").value.trim(),
        sync_to_customer: true,
      }),
    });
    document.getElementById("tpTags").value = "";
    document.getElementById("tpRoom").value = "";
    document.getElementById("tpFeedback").value = "";
    this.notify("已儲存出團偏好紀錄並同步更新至客戶檔案。");
    await this.loadCustomers();
  },

  async saveB2bComparison(e) {
    e.preventDefault();
    const rVal = Number(document.getElementById("b2bRetailVal").value || 39800);
    await this.api("/api/b2b-comparisons", {
      method: "POST",
      body: JSON.stringify({
        destination: document.getElementById("b2bDest").value.trim(),
        option_code: document.getElementById("b2bOpt").value,
        wholesaler: document.getElementById("b2bWs").value,
        days_flight_summary: document.getElementById("b2bFlight").value.trim(),
        tour_title: document.getElementById("b2bTitle").value.trim(),
        b2b_net_status: document.getElementById("b2bNetStatus").value.trim() || "待登入同業網確認",
        retail_price_val: rVal,
        retail_price_label: `NT$ ${rVal.toLocaleString("en-US")} 起`,
        highlights_meals_hotel: document.getElementById("b2bHighlights").value.trim(),
        seat_status: document.getElementById("b2bSeat").value.trim(),
      }),
    });
    document.getElementById("b2bAddFormDrawer").style.display = "none";
    this.notify("已新增同業對比方案（未確認同業淨價自動保留「待登入同業網確認」標記）。");
    await this.loadB2bComparisons();
  },

  async adoptB2bOption(bid) {
    const res = await this.api(`/api/b2b-comparisons/${bid}/adopt`, {
      method: "POST",
      body: "{}",
    });
    await Promise.all([this.loadItineraries(), this.loadB2bComparisons(), this.loadOverview()]);
    if (typeof SK2 !== "undefined" && SK2.populateControls) SK2.populateControls();

    const gateEl = document.getElementById("b2bDecisionGateBanner");
    if (gateEl) {
      gateEl.style.display = "block";
      gateEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; flex-wrap:wrap;">
          <div>
            <strong style="color:#164E3E;">【確認與決策閘門】已選定方案並建立草稿 <code>${this.esc(res.itinerary_code)}</code>（未確認項目標示 [待確認]）</strong>
            <div style="font-size:0.8rem; color:var(--ad-ink);">請確認下一步欲產出之客戶端交付物：</div>
          </div>
          <div class="action-row">
            <a href="${this.esc(res.proposal_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-navy">① 開啟富元六段式標準行程表 PDF</a>
            <button type="button" class="btn btn-sm btn-terra" onclick="ADM.jumpToSk2WithItn(${res.itinerary_id})">② 帶入 Social Kit v2 產出 IG 十頁輪播與 LINE 圖卡</button>
          </div>
        </div>
      `;
    }
    this.notify(`已選定同業方案轉入草稿 ${res.itinerary_code}，請於確認閘門選擇後續產出文件。`);
  },

  async jumpToSk2WithItn(itnId) {
    this.switchSec("schedule");
    const sel = document.getElementById("sk2SourceSelect");
    if (sel && typeof SK2 !== "undefined") {
      SK2.populateControls();
      sel.value = `ITN:${itnId}`;
      await SK2.onSourceChange();
      document.getElementById("socialKitV2Studio")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  },

  async deleteB2bComparison(bid) {
    if (!confirm("確定刪除此筆同業對比方案嗎？")) return;
    await this.api(`/api/b2b-comparisons/${bid}`, { method: "DELETE" });
    await this.loadB2bComparisons();
  },
};

window.addEventListener("DOMContentLoaded", () => {
  ADM.init();
});
